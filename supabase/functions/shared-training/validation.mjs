export const CONSENT_VERSION = "shared-training-v1";
export const API_FOOTBALL_SOURCE = "api-football";
export const CALCULATION_VERSIONS = Object.freeze({latourou:"latourou-v1",geoboard:"geoboard-v1"});

const ROOT_FORECAST_FIELDS = new Set(["action", "fixtureSource", "fixtureId", "forecast"]);
const FORECAST_FIELDS = new Set([
  "calculation_mode", "tradition", "algorithm_version", "start_code", "source_figures", "shield_figures",
  "predicted_outcome", "predicted_home_score", "predicted_away_score", "predicted_ht_home", "predicted_ht_away",
  "probability_home", "probability_draw", "probability_away", "predicted_first_goal_team",
  "expected_goals_home", "expected_goals_away", "probability_over_25", "probability_btts",
  "expected_corners_home", "expected_corners_away", "probability_corners_over_95",
  "probability_red_card", "probability_penalty"
]);
const GEOBOARD_FIGURE_NUMBERS = Object.freeze({
  "1-1-2-1":1, "1-2-2-2":2, "2-1-1-1":3, "2-2-1-2":4,
  "1-1-1-1":5, "1-2-1-2":6, "2-1-2-2":7, "2-2-2-1":8,
  "1-1-2-2":9, "1-2-2-1":10, "2-1-1-2":11, "2-2-1-1":12,
  "1-1-1-2":13, "1-2-1-1":14, "2-1-2-1":15, "2-2-2-2":16
});

const objectLike = value => value !== null && typeof value === "object" && !Array.isArray(value);
const fail = (code, message) => ({ok:false, code, message});
const inRange = (value, min, max) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const wholeInRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const optWholeInRange = (value, min, max) => value == null || wholeInRange(value, min, max);
const optNumberInRange = (value, min, max) => value == null || inRange(value, min, max);
const hasUnknownKeys = (value, allowed) => Object.keys(value).some(key => !allowed.has(key));
const xor = (a,b) => a ^ b;
const figureIndex = bits => bits.reduce((value,bit)=>(value<<1)|bit,0);
const figureCode = id => [8,4,2,1].map(mask => id&mask ? "1" : "2").join("");

export function deriveShieldFigures(sourceFigures, mode) {
  if (!Array.isArray(sourceFigures) || sourceFigures.length!==4
      || !sourceFigures.every(value=>typeof value==="string"&&/^[12]{4}$/.test(value))) return null;
  if (mode!=="latourou"&&mode!=="geoboard") return null;
  const mothers=sourceFigures.map(value=>figureIndex(value.split("").map(line=>line==="1"?1:0)));
  const bits=sourceFigures.map(value=>value.split("").map(line=>line==="1"?1:0));
  const daughters=Array.from({length:4},(_,row)=>figureIndex(bits.map(figure=>figure[row])));
  const association1=[xor(mothers[0],mothers[1]),xor(mothers[2],mothers[3]),
    xor(daughters[0],daughters[1]),xor(daughters[2],daughters[3])];
  let positions;
  let startCode=null;
  if(mode==="latourou"){
    const witnesses=[xor(association1[0],association1[1]),xor(association1[2],association1[3])];
    const judge=xor(witnesses[0],witnesses[1]);
    const reconciler=xor(judge,mothers[0]);
    positions=[...mothers,...daughters,...association1,...witnesses,judge,reconciler];
  }else{
    const pattern=sourceFigures[0].split("").join("-");
    startCode=GEOBOARD_FIGURE_NUMBERS[pattern]||null;
    if(!startCode)return null;
    const association2=[xor(association1[0],association1[1]),xor(association1[2],association1[3])];
    const association3=xor(association2[0],association2[1]);
    const association4=xor(association3,mothers[0]);
    const slots=[...mothers,...daughters,...association1,...association2,association3,association4];
    positions=Array(16).fill(null);
    slots.forEach((figure,slotIndex)=>{
      const houseIndex=((slotIndex-(startCode-1))%16+16)%16;
      positions[houseIndex]=figure;
    });
  }
  return {shieldFigures:positions.map(figureCode),startCode};
}

export function validateConsentRequest(body) {
  if (!objectLike(body) || hasUnknownKeys(body, new Set(["action", "accept", "consentVersion"]))) {
    return fail("INVALID_CONSENT_REQUEST", "Consent request has an invalid shape.");
  }
  if (body.action !== "consent" || typeof body.accept !== "boolean") {
    return fail("INVALID_CONSENT_REQUEST", "Explicit consent choice is required.");
  }
  if (body.accept && body.consentVersion !== CONSENT_VERSION) {
    return fail("CONSENT_VERSION_MISMATCH", "The current consent text must be displayed and accepted.");
  }
  return {ok:true, value:{accept:body.accept, consentVersion:body.accept?CONSENT_VERSION:null}};
}

export function validateForecastRequest(body) {
  if (!objectLike(body) || hasUnknownKeys(body, ROOT_FORECAST_FIELDS)) {
    return fail("INVALID_FORECAST_REQUEST", "Forecast request contains unsupported fields.");
  }
  if (body.action !== "forecast" || body.fixtureSource !== API_FOOTBALL_SOURCE) {
    return fail("UNSUPPORTED_FIXTURE_SOURCE", "Only server-verifiable API-Football fixtures are enabled for this first draft.");
  }
  const fixtureId = String(body.fixtureId ?? "").trim();
  if (!/^\d{1,12}$/.test(fixtureId)) {
    return fail("INVALID_FIXTURE_ID", "A numeric provider fixture ID is required.");
  }
  const p = body.forecast;
  if (!objectLike(p) || hasUnknownKeys(p, FORECAST_FIELDS)) {
    return fail("INVALID_FORECAST_PAYLOAD", "Forecast contains unsupported or missing fields.");
  }
  if (!["latourou", "geoboard"].includes(p.calculation_mode)) {
    return fail("INVALID_CALCULATION_MODE", "Calculation mode is not recognized.");
  }
  if (!["latourou", "classique", "maisons12"].includes(p.tradition)) {
    return fail("INVALID_TRADITION", "Tradition is not recognized.");
  }
  if (typeof p.algorithm_version !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(p.algorithm_version)
     || p.algorithm_version !== CALCULATION_VERSIONS[p.calculation_mode]) {
    return fail("INVALID_ALGORITHM_VERSION", "This endpoint accepts only the current calculation version for the selected mode.");
  }
  if (!Array.isArray(p.source_figures) || p.source_figures.length !== 4 || !p.source_figures.every(x => typeof x === "string" && /^[12]{4}$/.test(x))) {
    return fail("INVALID_SOURCE_FIGURES", "Exactly four four-line source figures are required.");
  }
  const derived=deriveShieldFigures(p.source_figures,p.calculation_mode);
  if (!derived) return fail("INVALID_SOURCE_FIGURES", "Source figures cannot be decoded for this calculation mode.");
  if (p.calculation_mode === "geoboard" && (!wholeInRange(p.start_code, 1, 16) || p.start_code!==derived.startCode)) {
    return fail("INVALID_START_CODE", "GEOBOARD start code must match the first source figure and be from 1 to 16.");
  }
  if (p.calculation_mode === "latourou" && p.start_code != null) {
    return fail("INVALID_START_CODE", "Latourou forecasts must not include a GEOBOARD start code.");
  }
  if (!Array.isArray(p.shield_figures) || p.shield_figures.length !== 16 || !p.shield_figures.every(x => typeof x === "string" && /^[12]{4}$/.test(x))) {
    return fail("INVALID_SHIELD_FIGURES", "Exactly sixteen four-line shield figures are required.");
  }
  if (p.shield_figures.some((figure,index)=>figure!==derived.shieldFigures[index])) {
    return fail("SHIELD_SOURCE_MISMATCH", "The submitted shield does not match the source figures and calculation mode.");
  }
  if (!["home", "draw", "away"].includes(p.predicted_outcome)) {
    return fail("INVALID_PREDICTED_OUTCOME", "Predicted outcome must be home, draw or away.");
  }
  if (!wholeInRange(p.predicted_home_score, 0, 20) || !wholeInRange(p.predicted_away_score, 0, 20)) {
    return fail("INVALID_PREDICTED_SCORE", "Predicted scores must be integers from 0 to 20.");
  }
  if (!optWholeInRange(p.predicted_ht_home, 0, 20) || !optWholeInRange(p.predicted_ht_away, 0, 20)) {
    return fail("INVALID_PREDICTED_HALFTIME", "Predicted half-time scores must be null or integers from 0 to 20.");
  }
  if ((p.predicted_ht_home == null) !== (p.predicted_ht_away == null)) {
    return fail("INCOMPLETE_PREDICTED_HALFTIME", "Provide both predicted half-time scores or neither.");
  }
  for (const field of ["probability_home", "probability_draw", "probability_away"]) {
    if (!inRange(p[field], 0, 1)) return fail("INVALID_PROBABILITY", `Invalid value for ${field}.`);
  }
  if (Math.abs(p.probability_home + p.probability_draw + p.probability_away - 1) > 0.02) {
    return fail("INCOHERENT_PROBABILITIES", "Home/draw/away probabilities must sum to approximately 1.");
  }
  if (p.predicted_first_goal_team != null && !["home", "away"].includes(p.predicted_first_goal_team)) {
    return fail("INVALID_FIRST_GOAL_TEAM", "First-goal team must be home, away or null.");
  }
  for (const field of ["expected_goals_home", "expected_goals_away"]) {
    if (!optNumberInRange(p[field], 0, 10)) return fail("INVALID_EXPECTED_GOALS", `Invalid value for ${field}.`);
  }
  for (const field of ["probability_over_25", "probability_btts", "probability_corners_over_95", "probability_red_card", "probability_penalty"]) {
    if (!optNumberInRange(p[field], 0, 1)) return fail("INVALID_PROBABILITY", `Invalid value for ${field}.`);
  }
  for (const field of ["expected_corners_home", "expected_corners_away"]) {
    if (!optNumberInRange(p[field], 0, 30)) return fail("INVALID_EXPECTED_CORNERS", `Invalid value for ${field}.`);
  }
  return {ok:true, value:{fixtureId, forecast:{...p}}};
}

export function validateResultSyncRequest(body) {
  if (!objectLike(body) || hasUnknownKeys(body, new Set(["action", "fixtureSource", "fixtureId"]))) {
    return fail("INVALID_RESULT_REQUEST", "Result-sync request contains unsupported fields.");
  }
  if (body.action !== "sync-result" || body.fixtureSource !== API_FOOTBALL_SOURCE) {
    return fail("UNSUPPORTED_FIXTURE_SOURCE", "Only server-verifiable API-Football results are enabled for this first draft.");
  }
  const fixtureId = String(body.fixtureId ?? "").trim();
  if (!/^\d{1,12}$/.test(fixtureId)) return fail("INVALID_FIXTURE_ID", "A numeric provider fixture ID is required.");
  return {ok:true, value:{fixtureId}};
}

export function normalizeOffsetTimestamp(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})$/i);
  if (!match) return null;
  const year=Number(match[1]), month=Number(match[2]), day=Number(match[3]);
  const hour=Number(match[4]), minute=Number(match[5]), second=Number(match[6]||0);
  const leapYear=year%4===0&&(year%100!==0||year%400===0);
  const daysInMonth=[31,leapYear?29:28,31,30,31,30,31,31,30,31,30,31][month-1]||0;
  if (month<1||month>12||day<1||day>daysInMonth||hour>23||minute>59||second>59) return null;
  const offset=match[8].toUpperCase();
  if (offset!=="Z") {
    const offsetHours=Number(offset.slice(1,3)), offsetMinutes=Number(offset.slice(4,6));
    if (offsetHours>14||offsetMinutes>59||(offsetHours===14&&offsetMinutes!==0)) return null;
  }
  const milliseconds = Date.parse(text);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
}

export function verifiedApiFootballMatch(responseRow, requestedFixtureId, nowMs = Date.now()) {
  if (!objectLike(responseRow)) return fail("FIXTURE_NOT_FOUND", "Provider fixture response is invalid.");
  const fixture = responseRow.fixture || {};
  const league = responseRow.league || {};
  const home = responseRow.teams?.home || {};
  const away = responseRow.teams?.away || {};
  const fixtureId = String(fixture.id ?? "");
  if (!fixtureId || fixtureId !== String(requestedFixtureId)) return fail("FIXTURE_ID_MISMATCH", "Provider returned a different fixture ID.");
  if (String(fixture.status?.short || "") !== "NS") return fail("FIXTURE_NOT_PREMATCH", "Provider does not report this fixture as not started.");
  const kickoffAt = normalizeOffsetTimestamp(fixture.date);
  if (!kickoffAt || Date.parse(kickoffAt) <= nowMs) return fail("FIXTURE_KICKOFF_UNVERIFIED", "A future timezone-aware provider kickoff is required.");
  const homeTeam = String(home.name || "").trim();
  const awayTeam = String(away.name || "").trim();
  const competitionName = String(league.name || "").trim();
  const competitionCode = league.id == null ? null : String(league.id);
  const country = String(league.country || "").trim() || null;
  if (!homeTeam || !awayTeam || homeTeam === awayTeam || !competitionName || !competitionCode) {
    return fail("FIXTURE_METADATA_INCOMPLETE", "Provider fixture is missing canonical match metadata.");
  }
  return {ok:true, value:{
    canonical_key:`api-football:${fixtureId}`,
    match_date:kickoffAt.slice(0, 10),
    kickoff_at:kickoffAt,
    competition_code:competitionCode,
    competition_name:competitionName,
    country,
    home_team:homeTeam,
    away_team:awayTeam,
    schedule_source:API_FOOTBALL_SOURCE,
    source_fixture_id:fixtureId
  }};
}

function numericProviderScore(value, max = 20) {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : null;
}

function providerCorners(rows, teamId) {
  const row = (Array.isArray(rows) ? rows : []).find(item => String(item?.team?.id ?? "") === String(teamId ?? ""));
  const item = (row?.statistics || []).find(stat => String(stat?.type || "").toLowerCase().includes("corner"));
  return numericProviderScore(item?.value, 40);
}

export function verifiedApiFootballResult(responseRow, requestedFixtureId) {
  if (!objectLike(responseRow) || String(responseRow.fixture?.id ?? "") !== String(requestedFixtureId)) {
    return fail("FIXTURE_ID_MISMATCH", "Provider returned a different fixture ID.");
  }
  const allowedFinalStatuses = new Set(["FT", "AET", "PEN", "AWD", "WO"]);
  if (!allowedFinalStatuses.has(String(responseRow.fixture?.status?.short || ""))) {
    return fail("RESULT_NOT_FINAL", "Provider has not confirmed a final result.");
  }
  const homeScore = numericProviderScore(responseRow.goals?.home);
  const awayScore = numericProviderScore(responseRow.goals?.away);
  if (homeScore == null || awayScore == null) return fail("INVALID_PROVIDER_SCORE", "Provider final score is missing or invalid.");
  const halftimeHome = numericProviderScore(responseRow.score?.halftime?.home);
  const halftimeAway = numericProviderScore(responseRow.score?.halftime?.away);
  const halftimePairValid = halftimeHome == null && halftimeAway == null
    ? true
    : halftimeHome != null && halftimeAway != null && halftimeHome <= homeScore && halftimeAway <= awayScore;
  const events = Array.isArray(responseRow.events) ? responseRow.events : null;
  let firstGoalTeam = null;
  let redCard = null;
  let penalty = null;
  if (events) {
    const homeId = String(responseRow.teams?.home?.id ?? "");
    const awayId = String(responseRow.teams?.away?.id ?? "");
    const goals = events.filter(event => String(event?.type || "").toLowerCase() === "goal"
      && !/missed|cancelled|disallowed/i.test(String(event?.detail || "")));
    goals.sort((a,b) => {
      const am = Number(a?.time?.elapsed ?? 999) + Number(a?.time?.extra ?? 0) / 100;
      const bm = Number(b?.time?.elapsed ?? 999) + Number(b?.time?.extra ?? 0) / 100;
      return am - bm;
    });
    if (goals.length) {
      const teamId = String(goals[0]?.team?.id ?? "");
      firstGoalTeam = teamId === homeId ? "home" : teamId === awayId ? "away" : null;
    }
    redCard = events.some(event => String(event?.type || "").toLowerCase() === "card"
      && /red|rouge|second yellow/i.test(String(event?.detail || "")));
    penalty = events.some(event => String(event?.type || "").toLowerCase() === "goal"
      && /penalty/i.test(String(event?.detail || "")));
  }
  if (!halftimePairValid) return fail("INVALID_PROVIDER_HALFTIME", "Provider half-time score conflicts with the final score.");
  const statistics = Array.isArray(responseRow.statistics) ? responseRow.statistics : [];
  return {ok:true, value:{
    home_score:homeScore,
    away_score:awayScore,
    halftime_home:halftimeHome,
    halftime_away:halftimeAway,
    corners_home:providerCorners(statistics, responseRow.teams?.home?.id),
    corners_away:providerCorners(statistics, responseRow.teams?.away?.id),
    first_goal_team:firstGoalTeam,
    red_card_occurred:redCard,
    penalty_occurred:penalty,
    events_complete:events !== null
  }};
}
