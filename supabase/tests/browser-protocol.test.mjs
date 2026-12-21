#!/usr/bin/env node
import assert from "node:assert/strict";
import {assertSharePermission,buildForecastRequest,buildResultSyncRequest,SHARED_CONSENT_VERSION} from "../browser/protocol.mjs";

assert.equal(SHARED_CONSENT_VERSION,"shared-training-v1");
assert.throws(()=>assertSharePermission({authenticated:false,collectionEnabled:true,consented:true}),/Connecte-toi/);
assert.throws(()=>assertSharePermission({authenticated:true,collectionEnabled:false,consented:true}),/désactivée/);
assert.throws(()=>assertSharePermission({authenticated:true,collectionEnabled:true,consented:false}),/consentement explicite/);
assert.doesNotThrow(()=>assertSharePermission({authenticated:true,collectionEnabled:true,consented:true}));
const record={
  fixture:{provider:"api-football",id:123456},
  calculationMode:"latourou",
  algorithmVersion:"latourou-v1",
  tradition:"latourou",
  mothers:[0,1,8,15],
  prediction:{probs:{home:0.99},lamH:4},
  settings:{apiFootballKey:"never-send-this"}
};
const request=buildForecastRequest(record);
assert.deepEqual(request,{
  action:"forecast",fixtureSource:"api-football",fixtureId:"123456",
  forecast:{calculation_mode:"latourou",tradition:"latourou",algorithm_version:"latourou-v1",
    start_code:null,source_figures:["2222","2221","1222","1111"]}
});
assert.equal(Object.hasOwn(request.forecast,"probability_home"),false);
assert.equal(Object.hasOwn(request.forecast,"predicted_home_score"),false);
assert.equal(JSON.stringify(request).includes("never-send-this"),false);
assert.equal(JSON.stringify(request).includes("0.99"),false,"Only inputs go to the server; it calculates the baseline output");

const geo=buildForecastRequest({...record,calculationMode:"geoboard",algorithmVersion:"geoboard-v1",startCode:3,
  mothers:[7,2,3,12],tradition:"classique"});
assert.deepEqual(geo.forecast.source_figures,["2111","2212","2211","1122"]);
assert.equal(geo.forecast.start_code,3);
assert.deepEqual(buildResultSyncRequest(record),{action:"sync-result",fixtureSource:"api-football",fixtureId:"123456"});
assert.throws(()=>buildForecastRequest({...record,fixture:{provider:"football-data",id:1}}),/API-Football/);
assert.throws(()=>buildForecastRequest({...record,mothers:[0,1,2]}),/four source figures/);
assert.throws(()=>buildForecastRequest({...record,algorithmVersion:"legacy-unknown"}),/calculation version/);
assert.throws(()=>buildForecastRequest({...record,calculationMode:"geoboard",algorithmVersion:"geoboard-v1",startCode:null}),/start code/);

console.log("Shared browser protocol: OK (explicit-session/consent gate, inputs-only payloads, no local predictions/API keys, fixture and version guardrails)");
