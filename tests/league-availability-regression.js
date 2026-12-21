#!/usr/bin/env node
"use strict";

// Provider/date filtering tests; run from the project root with:
// node tests/league-availability-regression.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const appScript = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(appScript, "The application inline script must exist");
const calculationStart = appScript.indexOf("const FIGURES = [");
const calculationEnd = appScript.indexOf("\nfunction buildCurrentShield(m)", calculationStart);
assert.ok(calculationStart >= 0 && calculationEnd > calculationStart, "Could not locate the league catalog");
const calculationSource = appScript.slice(calculationStart, calculationEnd);
const normStart = appScript.indexOf("function norm(s){");
const normEnd = appScript.indexOf("\nfunction canonicalTeam", normStart);
assert.ok(normStart >= 0 && normEnd > normStart, "Could not locate the league-name normalizer");
const normalizerSource = appScript.slice(normStart, normEnd);
const availabilityStart = appScript.indexOf("const DATE_LEAGUE_AVAILABILITY_CACHE=");
const availabilityEnd = appScript.indexOf("function scheduleTimeLabel(", availabilityStart);
assert.ok(availabilityStart >= 0 && availabilityEnd > availabilityStart, "Could not locate the date availability logic");
const availabilitySource = appScript.slice(availabilityStart, availabilityEnd);
const sportsScheduleStart = appScript.indexOf("function theSportsDBScheduleItem(");
const sportsScheduleEnd = appScript.indexOf("function providerOrderForRecord(", sportsScheduleStart);
assert.ok(sportsScheduleStart >= 0 && sportsScheduleEnd > sportsScheduleStart, "Could not locate TheSportsDB schedule lookup");
const sportsScheduleSource = appScript.slice(sportsScheduleStart, sportsScheduleEnd);

const calls = {apiFootball:0, footballData:0, sportsDb:0};
const context = vm.createContext({URLSearchParams});
vm.runInContext(`${calculationSource}\n${normalizerSource}`, context);
context.DB = {
  settings:{provider:"auto", apiFootballKey:"test-key-af", apiKey:"test-key-fd"},
  leagueCache:{}
};
context.apiFootballLeagueMatch = () => false;
context.PROVIDER_LABEL = {"api-football":"API-Football","football-data":"football-data.org","thesportsdb":"TheSportsDB"};
context.apiFootballGet = async () => {
  calls.apiFootball++;
  return {response:[
    {league:{id:39},teams:{home:{name:"Arsenal"},away:{name:"Liverpool"}}},
    {league:{id:61},teams:{home:{name:"Paris SG"},away:{name:"Marseille"}}},
    {league:{id:999},teams:{home:{name:"Unknown FC"},away:{name:"Other FC"}}}
  ]};
};
context.footballDataGet = async () => {
  calls.footballData++;
  return {matches:[
    {competition:{code:"PL"},homeTeam:{name:"Arsenal"},awayTeam:{name:"Liverpool"}},
    {competition:{code:"PD"},homeTeam:{name:"Real Madrid"},awayTeam:{name:"Barcelona"}}
  ]};
};
const sportsEvents=[
  {idLeague:"4331",strLeague:"Bundesliga",strCountry:"Germany",strHomeTeam:"Bayern Munich",strAwayTeam:"Borussia Dortmund"},
  {idLeague:"4644",strLeague:"Israeli Premier League",strCountry:"Israel",strHomeTeam:"Maccabi Haifa",strAwayTeam:"Maccabi Tel Aviv"},
  {idLeague:"4966",strLeague:"Israeli Liga Leumit",strCountry:"Israel",strHomeTeam:"Hapoel Kfar Shalem",strAwayTeam:"Bnei Yehuda"},
  {idLeague:"4966",strLeague:"Israeli Liga Leumit",strCountry:"Israel",strHomeTeam:"Ironi Modi'in",strAwayTeam:"Hapoel Kfar Saba"}
];
context.tsGet = async path => {
  calls.sportsDb++;
  const leagueId=new URLSearchParams(String(path).split("?")[1]||"").get("l");
  return {events:sportsEvents.filter(event=>!leagueId||String(event.idLeague)===leagueId)};
};
vm.runInContext(availabilitySource, context);

(async()=>{
  const raw = await vm.runInContext('getDateLeagueAvailability("2026-12-18")', context);
  const result = JSON.parse(JSON.stringify(raw));
  assert.equal(result.ok, true, "Availability should succeed when at least one provider responds");
  assert.deepEqual(result.rows.map(row=>row.id), ["pl","l1","liga","bundes","dyn-thesportsdb-4966","dyn-thesportsdb-4644"],
    "Static and previously unlisted competitions with fixtures on the selected date should be offered");
  assert.deepEqual(result.rows.map(row=>row.count), [1,1,1,1,2,1],
    "The same match reported by two providers must not be counted twice");
  const dynamicLeague = JSON.parse(JSON.stringify(vm.runInContext('LEAGUE("dyn-thesportsdb-4644")',context)));
  assert.equal(String(dynamicLeague.ts),"4644", "A dynamic TheSportsDB league must retain its provider ID for the follow-up schedule query");
  vm.runInContext(sportsScheduleSource,context);
  const dynamicSchedule = JSON.parse(JSON.stringify(await vm.runInContext('fetchTheSportsDBSchedule("2026-12-18","dyn-thesportsdb-4644")',context)));
  assert.equal(dynamicSchedule.length,1, "Selecting a newly detected league should load only its fixtures");
  assert.equal(dynamicSchedule[0].home,"Maccabi Haifa");
  assert.deepEqual(calls, {apiFootball:1,footballData:1,sportsDb:2},
    "Availability should use one date-wide query per configured provider, followed by one scoped league query");

  const select = {innerHTML:"",value:""};
  const selected = vm.runInContext('dateLeagueOptions(__select,__availability,"civ")',
    Object.assign(context, {__select:select,__availability:raw}));
  assert.equal(selected, "pl", "If the saved league has no fixture, choose the first available league");
  assert.match(select.innerHTML, /value="pl"/);
  assert.match(select.innerHTML, /value="bundes"/);
  assert.match(select.innerHTML, /value="dyn-thesportsdb-4644"/);
  assert.match(select.innerHTML, /Israeli Premier League/);
  assert.doesNotMatch(select.innerHTML, /value="civ"/, "A league without a fixture must not appear in the filtered menu");
  assert.match(select.innerHTML, /value="autre"/, "Manual custom competition must remain available");

  const elements={
    leagueSel:{innerHTML:"",value:"civ",disabled:false},
    dayLeague:{innerHTML:"",value:"civ",disabled:false},
    matchDate:{value:"2026-12-18"},
    dayDate:{value:"2026-12-18"},
    singleLeagueAvailability:{textContent:""},
    dayLeagueAvailability:{textContent:""}
  };
  context.document={getElementById:id=>elements[id]};
  context.saveDB=()=>{};
  context.updateTeamSuggestions=id=>{context.lastTeamSuggestions=id;};
  context.loadSingleFixtures=async()=>{};
  context.loadDayFixtures=async()=>{};
  await vm.runInContext('refreshDateLeagueOptions("single",{reload:false})', context);
  await vm.runInContext('refreshDateLeagueOptions("day",{reload:false})', context);
  assert.equal(elements.leagueSel.value,"pl", "Match unique must filter its league menu by match date");
  assert.equal(elements.dayLeague.value,"pl", "Journée must filter its league menu by its own date");
  assert.doesNotMatch(elements.leagueSel.innerHTML,/value="civ"/);
  assert.doesNotMatch(elements.dayLeague.innerHTML,/value="civ"/);
  assert.match(elements.singleLeagueAvailability.textContent,/6 ligue/);
  assert.match(elements.dayLeagueAvailability.textContent,/6 ligue/);

  // Verify the cache shares the date-wide results instead of repeating all provider calls.
  await vm.runInContext('getDateLeagueAvailability("2026-12-18")', context);
  assert.deepEqual(calls, {apiFootball:1,footballData:1,sportsDb:2});
  console.log("League availability regression: OK (both date filters, provider union, deduplication, manual option and cache)");
})().catch(error=>{console.error(error);process.exitCode=1;});
