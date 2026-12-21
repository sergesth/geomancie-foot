import {
  CONSENT_VERSION,
  validateConsentRequest,
  validateForecastRequest,
  validateResultSyncRequest,
  verifiedApiFootballMatch,
  verifiedApiFootballResult
} from "./validation.mjs";
import {computeSharedForecast} from "./model.mjs";

const DEFAULT_ALLOWED_ORIGINS = ["https://sergesth.github.io"];
const MAX_BODY_BYTES = 24 * 1024;
type CorsHeaders = Record<string, string>;
type AuthenticatedUser = {id:string; token:string};
type DbError = Error & {status?:number; dbCode?:string};
type ServiceRequestOptions = {method?:string; body?:string; headers?:Record<string,string>; signal?:AbortSignal};
type BodyResult = {error:string; body?:undefined}|{error?:undefined; body:Record<string,unknown>};
const FINAL_ERROR = (code:string, message:string) => ({code, message});

function env(name:string):string {
  return Deno.env.get(name) || "";
}
function allowedOrigins():string[] {
  const configured = env("ALLOWED_ORIGINS").split(",").map(x => x.trim()).filter(Boolean);
  return configured.length ? configured : DEFAULT_ALLOWED_ORIGINS;
}
function makeCorsHeaders(request:Request):CorsHeaders|null {
  const origin = request.headers.get("origin");
  const headers:CorsHeaders = {
    "Vary":"Origin",
    "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-supabase-api-version",
    "Access-Control-Max-Age":"600"
  };
  if (!origin) return headers;
  if (!allowedOrigins().includes(origin)) return null;
  headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function jsonResponse(status:number, body:unknown, cors:CorsHeaders):Response {
  const encoded=JSON.stringify(body);
  return new Response(encoded===undefined?"null":encoded, {status, headers:{"Content-Type":"application/json; charset=utf-8", ...cors}});
}
function fail(status:number, code:string, message:string, cors:CorsHeaders):Response {
  return jsonResponse(status, {ok:false, error:code, message}, cors);
}
function authToken(request:Request):string {
  const value = request.headers.get("authorization") || "";
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}
async function readBody(request:Request):Promise<BodyResult> {
  const length = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return {error:"BODY_TOO_LARGE"};
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) return {error:"BODY_TOO_LARGE"};
  try {
    const body = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? {body} : {error:"INVALID_JSON"};
  } catch (_) {
    return {error:"INVALID_JSON"};
  }
}
function keyFromJsonMap(name:string):string {
  try {
    const parsed=JSON.parse(env(name));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      && typeof parsed.default === "string" ? parsed.default : "";
  } catch (_) {
    return "";
  }
}
function publicApiKey():string {
  return keyFromJsonMap("SUPABASE_PUBLISHABLE_KEYS") || env("SUPABASE_ANON_KEY");
}
function sharedWritesEnabled():boolean {
  return env("SHARED_TRAINING_ENABLED").toLowerCase() === "true";
}
type ServiceCredential = {key:string; legacyJwt:boolean};
function serviceCredential():ServiceCredential {
  const modern=keyFromJsonMap("SUPABASE_SECRET_KEYS");
  if (modern) return {key:modern,legacyJwt:false};
  const legacy=env("SUPABASE_SERVICE_ROLE_KEY");
  return {key:legacy,legacyJwt:!!legacy};
}
function requiredServerConfig():string[] {
  const missing:string[]=[];
  if (!env("SUPABASE_URL")) missing.push("SUPABASE_URL");
  if (!publicApiKey()) missing.push("SUPABASE_PUBLISHABLE_KEYS or SUPABASE_ANON_KEY");
  if (!serviceCredential().key) missing.push("SUPABASE_SECRET_KEYS or SUPABASE_SERVICE_ROLE_KEY");
  return missing;
}
async function authenticate(request:Request):Promise<AuthenticatedUser|null> {
  const token = authToken(request);
  const baseUrl = env("SUPABASE_URL").replace(/\/$/, "");
  const apiKey = publicApiKey();
  if (!token || !baseUrl || !apiKey) return null;
  try {
    const response = await fetch(`${baseUrl}/auth/v1/user`, {
      headers:{apikey:apiKey, Authorization:`Bearer ${token}`},
      signal:AbortSignal.timeout(7000)
    });
    if (!response.ok) return null;
    const user = await response.json();
    return user && typeof user.id === "string" ? {id:user.id, token} : null;
  } catch (_) {
    return null;
  }
}
function restHeaders():Record<string,string> {
  const credential=serviceCredential();
  const headers:Record<string,string>={apikey:credential.key, "Content-Type":"application/json", Accept:"application/json"};
  // Legacy service-role keys are JWTs and need the bearer header. New secret
  // API keys are opaque: Supabase requires them only in `apikey`.
  if (credential.legacyJwt) headers.Authorization=`Bearer ${credential.key}`;
  return headers;
}
async function serviceRequest(path:string, options:ServiceRequestOptions = {}):Promise<any> {
  const baseUrl = env("SUPABASE_URL").replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/rest/v1/${path}`, {
    ...options,
    headers:{...restHeaders(), ...(options.headers || {})},
    signal:options.signal || AbortSignal.timeout(9000)
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch (_) { parsed = null; }
  if (!response.ok) {
    const dbCode = parsed && typeof parsed.code === "string" ? parsed.code : "";
    const error = new Error(`database_http_${response.status}`) as DbError;
    error.status = response.status;
    error.dbCode = dbCode;
    throw error;
  }
  return parsed;
}
async function callRpc(name:string, payload:Record<string,unknown>):Promise<any> {
  return serviceRequest(`rpc/${name}`, {method:"POST", body:JSON.stringify(payload)});
}
async function getConsent(userId:string):Promise<boolean> {
  const query = new URLSearchParams({select:"consent_version", contributor_id:`eq.${userId}`, limit:"1"});
  const rows = await serviceRequest(`contribution_consents?${query.toString()}`, {method:"GET"});
  return Array.isArray(rows) && rows.some(row => row.consent_version === CONSENT_VERSION);
}
async function handleConsentStatus(user:AuthenticatedUser, cors:CorsHeaders):Promise<Response> {
  try {
    return jsonResponse(200, {ok:true, consented:await getConsent(user.id), consentVersion:CONSENT_VERSION,
      collectionEnabled:sharedWritesEnabled()}, cors);
  } catch (_) {
    return fail(503, "CONSENT_CHECK_UNAVAILABLE", "Consent could not be checked.", cors);
  }
}
async function fetchApiFootballFixture(fixtureId:string):Promise<any> {
  const key = env("API_FOOTBALL_SERVER_KEY");
  if (!key) throw new Error("server_provider_not_configured");
  const url = `https://v3.football.api-sports.io/fixtures?id=${encodeURIComponent(fixtureId)}&timezone=UTC`;
  const response = await fetch(url, {
    headers:{"x-apisports-key":key, Accept:"application/json"},
    signal:AbortSignal.timeout(9000)
  });
  if (!response.ok) throw new Error("provider_unavailable");
  const payload = await response.json();
  if (payload && payload.errors && Object.keys(payload.errors).length) throw new Error("provider_unavailable");
  const rows = Array.isArray(payload?.response) ? payload.response : [];
  if (rows.length !== 1) throw new Error("provider_fixture_not_found");
  return rows[0];
}
function safeDbError(error:DbError|null|undefined) {
  if (error && error.dbCode === "23505") return FINAL_ERROR("DATA_CONFLICT", "This forecast, result or provider-fixture mapping conflicts with existing data.");
  if (error && error.dbCode === "42501") return FINAL_ERROR("CONSENT_REQUIRED", "Explicit sharing consent is required.");
  if (error && error.dbCode === "23514") return FINAL_ERROR("DATA_CONSTRAINT", "The database rejected inconsistent data.");
  if (error && error.dbCode === "P0001") return FINAL_ERROR("FORECAST_REJECTED", "The server rejected this forecast under its pre-kickoff or immutability rules.");
  if (error && error.dbCode === "P0002") return FINAL_ERROR("SHARED_MATCH_NOT_FOUND", "No shared match is linked to this provider fixture.");
  if (error && error.dbCode === "22023") return FINAL_ERROR("INVALID_SHARED_DATA", "The server rejected the supplied shared-data values.");
  return FINAL_ERROR("DATABASE_UNAVAILABLE", "The shared dataset could not be updated.");
}
function safeDbStatus(error:DbError|null|undefined):number {
  if (error?.status === 409 || error?.dbCode === "23505") return 409;
  if (error?.dbCode === "42501") return 403;
  if (error?.dbCode === "P0002") return 404;
  if (error?.dbCode && ["23514","P0001","22023"].includes(error.dbCode)) return 422;
  return 503;
}
async function handleConsent(body:Record<string,unknown>, user:AuthenticatedUser, cors:CorsHeaders):Promise<Response> {
  const checked = validateConsentRequest(body);
  if (!checked.ok) return fail(400, checked.code, checked.message, cors);
  if (checked.value.accept && !sharedWritesEnabled()) {
    return fail(503, "SHARED_TRAINING_DISABLED", "Shared data collection is not enabled for this project.", cors);
  }
  if (!checked.value.accept) {
    const token = authTokenFromUser(user);
    try {
      const result = await fetch(`${env("SUPABASE_URL").replace(/\/$/, "")}/rest/v1/rpc/delete_my_shared_contributions`, {
        method:"POST",
        headers:{apikey:publicApiKey(), Authorization:`Bearer ${token}`, "Content-Type":"application/json"},
        body:"{}",
        signal:AbortSignal.timeout(9000)
      });
      if (!result.ok) return fail(503, "WITHDRAWAL_UNAVAILABLE", "The contribution withdrawal could not be completed; try again later.", cors);
      return jsonResponse(200, {ok:true, status:"withdrawn"}, cors);
    } catch (_) {
      return fail(503, "WITHDRAWAL_UNAVAILABLE", "The contribution withdrawal could not be completed; try again later.", cors);
    }
  }
  try {
    const consentedAt = await callRpc("record_contribution_consent", {
      p_contributor_id:user.id,
      p_consent_version:CONSENT_VERSION
    });
    return jsonResponse(200, {ok:true, status:"consented", consentedAt}, cors);
  } catch (caught) {
    const error=caught as DbError;
    console.error("shared-training:consent_write_failed", error?.dbCode || "unknown");
    return fail(503, "CONSENT_UNAVAILABLE", "Consent could not be recorded; sharing remains off.", cors);
  }
}
function authTokenFromUser(user:AuthenticatedUser):string { return user.token || ""; }
async function handleForecast(body:Record<string,unknown>, user:AuthenticatedUser, cors:CorsHeaders):Promise<Response> {
  const checked = validateForecastRequest(body);
  if (!checked.ok) return fail(400, checked.code, checked.message, cors);
  if (!sharedWritesEnabled()) return fail(503, "SHARED_TRAINING_DISABLED", "Shared data collection is not enabled for this project.", cors);
  let canonicalForecast:ReturnType<typeof computeSharedForecast>;
  try { canonicalForecast=computeSharedForecast(checked.value.forecast); }
  catch (_) { return fail(422, "SHARED_CALCULATION_FAILED", "The server could not reproduce this calculation input.", cors); }
  let hasConsent = false;
  try { hasConsent = await getConsent(user.id); }
  catch (_) { return fail(503, "CONSENT_CHECK_UNAVAILABLE", "Consent could not be checked; no data was sent.", cors); }
  if (!hasConsent) return fail(403, "CONSENT_REQUIRED", "Explicit opt-in is required before sharing a forecast.", cors);
  let providerRow:any;
  try { providerRow = await fetchApiFootballFixture(checked.value.fixtureId); }
  catch (caught) {
    const error=caught as Error;
    if (String(error?.message).includes("not_configured")) return fail(503, "SERVER_PROVIDER_NOT_CONFIGURED", "Server-side fixture verification is not configured; no data was sent.", cors);
    if (String(error?.message).includes("not_found")) return fail(422, "FIXTURE_NOT_FOUND", "The server could not verify this provider fixture.", cors);
    return fail(502, "FIXTURE_PROVIDER_UNAVAILABLE", "The fixture provider could not be reached; no data was sent.", cors);
  }
  const verified = verifiedApiFootballMatch(providerRow, checked.value.fixtureId);
  if (!verified.ok) return fail(422, verified.code, verified.message, cors);
  try {
    const result = await callRpc("submit_shared_forecast", {
      p_contributor_id:user.id,
      p_match:verified.value,
      p_forecast:canonicalForecast,
      p_source_fixture_id:checked.value.fixtureId
    });
    if (result?.status === "duplicate") return jsonResponse(409, {ok:false, error:"DUPLICATE_FORECAST", matchId:result.match_id}, cors);
    return jsonResponse(201, {ok:true, status:"created", matchId:result?.match_id, forecastId:result?.forecast_id}, cors);
  } catch (caught) {
    const error=caught as DbError;
    const safe = safeDbError(error);
    console.error("shared-training:forecast_write_failed", error?.dbCode || "unknown");
    return fail(safeDbStatus(error), safe.code, safe.message, cors);
  }
}
async function handleResultSync(body:Record<string,unknown>, user:AuthenticatedUser, cors:CorsHeaders):Promise<Response> {
  const checked = validateResultSyncRequest(body);
  if (!checked.ok) return fail(400, checked.code, checked.message, cors);
  if (!sharedWritesEnabled()) return fail(503, "SHARED_TRAINING_DISABLED", "Shared result collection is not enabled for this project.", cors);
  let hasConsent = false;
  try { hasConsent = await getConsent(user.id); }
  catch (_) { return fail(503, "CONSENT_CHECK_UNAVAILABLE", "Consent could not be checked; no data was sent.", cors); }
  if (!hasConsent) return fail(403, "CONSENT_REQUIRED", "Explicit opt-in is required before syncing shared results.", cors);

  let sourceLinks:any;
  try {
    const query = new URLSearchParams({select:"match_id", source:"eq.api-football", source_fixture_id:`eq.${checked.value.fixtureId}`, limit:"1"});
    sourceLinks = await serviceRequest(`match_sources?${query.toString()}`, {method:"GET"});
  } catch (_) { return fail(503, "MATCH_LOOKUP_UNAVAILABLE", "The shared match could not be checked.", cors); }
  if (!Array.isArray(sourceLinks) || !sourceLinks[0]?.match_id) return fail(404, "SHARED_MATCH_NOT_FOUND", "No shared forecast is registered for this provider fixture.", cors);
  let ownForecasts:any;
  try {
    const query = new URLSearchParams({select:"id", match_id:`eq.${sourceLinks[0].match_id}`, contributor_id:`eq.${user.id}`, limit:"1"});
    ownForecasts = await serviceRequest(`forecasts?${query.toString()}`, {method:"GET"});
  } catch (_) { return fail(503, "FORECAST_LOOKUP_UNAVAILABLE", "The contributor forecast could not be checked.", cors); }
  if (!Array.isArray(ownForecasts) || !ownForecasts.length) return fail(403, "FORECAST_OWNERSHIP_REQUIRED", "A contributor can sync results only for a match they shared.", cors);

  let providerRow:any;
  try { providerRow = await fetchApiFootballFixture(checked.value.fixtureId); }
  catch (caught) {
    const error=caught as Error;
    if (String(error?.message).includes("not_configured")) return fail(503, "SERVER_PROVIDER_NOT_CONFIGURED", "Server-side result verification is not configured.", cors);
    if (String(error?.message).includes("not_found")) return fail(422, "FIXTURE_NOT_FOUND", "The provider fixture could not be verified.", cors);
    return fail(502, "RESULT_PROVIDER_UNAVAILABLE", "The result provider could not be reached.", cors);
  }
  const verified = verifiedApiFootballResult(providerRow, checked.value.fixtureId);
  if (!verified.ok) return fail(422, verified.code, verified.message, cors);
  try {
    const result = await callRpc("record_verified_result", {
      p_source:"api-football",
      p_source_record_id:checked.value.fixtureId,
      p_home_score:verified.value.home_score,
      p_away_score:verified.value.away_score,
      p_halftime_home:verified.value.halftime_home,
      p_halftime_away:verified.value.halftime_away,
      p_corners_home:verified.value.corners_home,
      p_corners_away:verified.value.corners_away,
      p_first_goal_team:verified.value.first_goal_team,
      p_red_card_occurred:verified.value.red_card_occurred,
      p_penalty_occurred:verified.value.penalty_occurred,
      p_events_complete:verified.value.events_complete
    });
    return jsonResponse(200, {ok:true, status:result?.status||"synced"}, cors);
  } catch (caught) {
    const error=caught as DbError;
    const safe = safeDbError(error);
    console.error("shared-training:result_write_failed", error?.dbCode || "unknown");
    return fail(safeDbStatus(error), safe.code, safe.message, cors);
  }
}

async function handler(request:Request):Promise<Response> {
  const cors = makeCorsHeaders(request);
  if (cors === null) return new Response(null, {status:403});
  if (request.method === "OPTIONS") return new Response(null, {status:204, headers:cors});
  if (request.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED", "POST is required.", cors);
  const missing = requiredServerConfig();
  if (missing.length) return fail(503, "SERVER_NOT_CONFIGURED", "Shared collection is not configured; no data was sent.", cors);
  const token = authToken(request);
  if (!token) return fail(401, "AUTH_REQUIRED", "A valid Supabase Auth session is required.", cors);
  const user = await authenticate(request);
  if (!user) return fail(401, "AUTH_INVALID", "The Auth session could not be verified.", cors);
  user.token = token;
  const parsed = await readBody(request);
  if (parsed.error === "BODY_TOO_LARGE") return fail(413, "BODY_TOO_LARGE", "Request body is too large.", cors);
  if (parsed.error) return fail(400, parsed.error, "Request must be a JSON object.", cors);
  if (!parsed.body) return fail(400, "INVALID_JSON", "Request must be a JSON object.", cors);
  const body = parsed.body;
  if (body.action === "consent-status" && Object.keys(body).length === 1) return await handleConsentStatus(user, cors);
  if (body.action === "consent") return await handleConsent(body, user, cors);
  if (body.action === "forecast") return await handleForecast(body, user, cors);
  if (body.action === "sync-result") return await handleResultSync(body, user, cors);
  if (body.action === "withdraw" && Object.keys(body).length === 1) {
    return await handleConsent({action:"consent", accept:false}, user, cors);
  }
  return fail(400, "UNKNOWN_ACTION", "Action is not supported.", cors);
}

Deno.serve(async request => {
  try {
    return await handler(request);
  } catch (caught) {
    const cors = makeCorsHeaders(request);
    if (cors === null) return new Response(null, {status:403});
    const name=caught instanceof Error?caught.name:"unknown";
    console.error("shared-training:unhandled_request_failure", name);
    return fail(500, "INTERNAL_ERROR", "The request could not be completed; no success is assumed.", cors);
  }
});
