#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  CONSENT_VERSION,
  validateConsentRequest,
  validateForecastRequest,
  validateResultSyncRequest,
  normalizeOffsetTimestamp,
  deriveShieldFigures,
  verifiedApiFootballMatch,
  verifiedApiFootballResult
} from "../functions/shared-training/validation.mjs";

const validForecast = {
  calculation_mode:"latourou",
  tradition:"latourou",
  algorithm_version:"latourou-v1",
  start_code:null,
  source_figures:["1111","1212","2121","2222"]
};
const knownGeoSources=["2111","2212","2211","1122"];
const knownGeoBoard=deriveShieldFigures(knownGeoSources,"geoboard");
assert.equal(knownGeoBoard.startCode,3);
assert.deepEqual(knownGeoBoard.shieldFigures,[
  "2211","1122","2221","1221","1112","1212","2121","1111",
  "1222","2122","1212","1122","2112","2221","2111","2212"
],"The server figure derivation must match the reviewed GEOBOARD reference");

const forecastRequest = {action:"forecast",fixtureSource:"api-football",fixtureId:"123456",forecast:validForecast};
const geoForecast={...validForecast,calculation_mode:"geoboard",algorithm_version:"geoboard-v1",start_code:3,source_figures:knownGeoSources};
const checkedGeo=validateForecastRequest({...forecastRequest,forecast:geoForecast});
assert.equal(checkedGeo.ok,true);
assert.equal(checkedGeo.value.forecast.start_code,3);
assert.deepEqual(checkedGeo.value.forecast.shield_figures,knownGeoBoard.shieldFigures);
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...geoForecast,start_code:4}}).code,"INVALID_START_CODE");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...geoForecast,start_code:null}}).code,"INVALID_START_CODE");

const checkedForecast = validateForecastRequest(forecastRequest);
assert.equal(checkedForecast.ok,true);
assert.equal(checkedForecast.value.fixtureId,"123456");
assert.equal(checkedForecast.value.forecast.algorithm_version,"latourou-v1");
assert.equal(checkedForecast.value.forecast.shield_figures.length,16);
assert.equal(validateForecastRequest({...forecastRequest,apiKey:"must-never-be-accepted"}).code,"INVALID_FORECAST_REQUEST");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...validForecast,api_key:"must-never-be-accepted"}}).code,"INVALID_FORECAST_PAYLOAD");
assert.equal(validateForecastRequest({...forecastRequest,userId:"forged-user"}).code,"INVALID_FORECAST_REQUEST");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...validForecast,predicted_at:"2026-12-19T00:00:00Z"}}).code,"INVALID_FORECAST_PAYLOAD",
  "Clients must not submit or backdate predicted_at");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...validForecast,predicted_home_score:99}}).code,"INVALID_FORECAST_PAYLOAD",
  "Predicted scores must be calculated by the server, not supplied by the client");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...validForecast,probability_home:0.99}}).code,"INVALID_FORECAST_PAYLOAD",
  "Client probabilities must never be inserted into the shared baseline");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...validForecast,shield_figures:knownGeoBoard.shieldFigures}}).code,"INVALID_FORECAST_PAYLOAD",
  "The client must not supply derived shield figures");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...validForecast,algorithm_version:"latourou-v2"}}).code,"INVALID_ALGORITHM_VERSION",
  "A client must not label output with an unregistered calculation version");
assert.equal(validateForecastRequest({...forecastRequest,forecast:{...validForecast,source_figures:["1111"]}}).code,"INVALID_SOURCE_FIGURES");
assert.equal(validateForecastRequest({...forecastRequest,fixtureSource:"thesportsdb"}).code,"UNSUPPORTED_FIXTURE_SOURCE");

assert.equal(validateConsentRequest({action:"consent",accept:true,consentVersion:CONSENT_VERSION}).ok,true);
assert.equal(validateConsentRequest({action:"consent",accept:true,consentVersion:"old"}).code,"CONSENT_VERSION_MISMATCH");
assert.equal(validateConsentRequest({action:"consent",accept:false}).ok,true);
assert.equal(validateResultSyncRequest({action:"sync-result",fixtureSource:"api-football",fixtureId:"42"}).ok,true);
assert.equal(validateResultSyncRequest({action:"sync-result",fixtureSource:"api-football",fixtureId:"x"}).code,"INVALID_FIXTURE_ID");
assert.equal(normalizeOffsetTimestamp("2026-12-22T18:00:00+00:00"),"2026-12-22T18:00:00.000Z");
assert.equal(normalizeOffsetTimestamp("2026-02-30T18:00:00Z"),null,"Impossible calendar dates must not be normalized into another day");
assert.equal(normalizeOffsetTimestamp("2026-12-22T18:00:00"),null,"Provider timestamps without a zone are not verifiable");
assert.equal(normalizeOffsetTimestamp("2026-12-22T18:00:00+15:00"),null,"Impossible timezone offsets must be rejected");

const futureFixture = {
  fixture:{id:123456,date:"2026-12-22T18:00:00+00:00",status:{short:"NS"}},
  league:{id:61,name:"Ligue 1",country:"France"},
  teams:{home:{id:10,name:"Home FC"},away:{id:20,name:"Away FC"}}
};
const verifiedMatch=verifiedApiFootballMatch(futureFixture,"123456",Date.parse("2026-12-21T12:00:00Z"));
assert.equal(verifiedMatch.ok,true);
assert.equal(verifiedMatch.value.canonical_key,"api-football:123456");
assert.equal(verifiedMatch.value.kickoff_at,"2026-12-22T18:00:00.000Z");
assert.equal(verifiedMatch.value.schedule_source,"api-football");
assert.equal(verifiedApiFootballMatch(futureFixture,"999",Date.parse("2026-12-21T12:00:00Z")).code,"FIXTURE_ID_MISMATCH");
assert.equal(verifiedApiFootballMatch({...futureFixture,fixture:{...futureFixture.fixture,date:"2026-12-22T18:00:00"}},"123456",Date.parse("2026-12-21T12:00:00Z")).code,"FIXTURE_KICKOFF_UNVERIFIED");
assert.equal(verifiedApiFootballMatch({...futureFixture,fixture:{...futureFixture.fixture,status:{short:"FT"}}},"123456",Date.parse("2026-12-21T12:00:00Z")).code,"FIXTURE_NOT_PREMATCH");

const finalFixture = {
  fixture:{id:123456,status:{short:"FT"}},
  goals:{home:2,away:1},
  score:{halftime:{home:1,away:0}},
  teams:{home:{id:10},away:{id:20}},
  events:[
    {type:"Goal",detail:"Normal Goal",time:{elapsed:17,extra:null},team:{id:10}},
    {type:"Card",detail:"Red Card",time:{elapsed:72,extra:null},team:{id:20}},
    {type:"Goal",detail:"Penalty",time:{elapsed:80,extra:null},team:{id:20}}
  ],
  statistics:[
    {team:{id:10},statistics:[{type:"Corner Kicks",value:6}]},
    {team:{id:20},statistics:[{type:"Corner Kicks",value:4}]}
  ]
};
const verifiedResult=verifiedApiFootballResult(finalFixture,"123456");
assert.equal(verifiedResult.ok,true);
assert.deepEqual(verifiedResult.value,{
  home_score:2,away_score:1,halftime_home:1,halftime_away:0,
  corners_home:6,corners_away:4,first_goal_team:"home",
  red_card_occurred:true,penalty_occurred:true,events_complete:true
});
assert.equal(verifiedApiFootballResult({...finalFixture,fixture:{id:123456,status:{short:"1H"}}},"123456").code,"RESULT_NOT_FINAL");
assert.equal(verifiedApiFootballResult({...finalFixture,goals:{home:null,away:1}},"123456").code,"INVALID_PROVIDER_SCORE");

console.log("Shared-training validation: OK (strict opt-in, inputs-only intake, no client predictions or API keys, provider verification and result checks)");
