#!/usr/bin/env node
"use strict";

// Prediction metadata, local migration, duplicate prevention and result validation.
// Run from the project root with: node tests/prediction-data-regression.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const appScript = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(appScript, "The inline application script must exist");

function sliceBetween(startNeedle, endNeedle, label) {
  const start = appScript.indexOf(startNeedle);
  const end = appScript.indexOf(endNeedle, start);
  assert.ok(start >= 0 && end > start, `Could not find ${label}`);
  return appScript.slice(start, end);
}

const metadataSource = sliceBetween("// Bump the relevant calculation version", "function emptyEventLearning()", "record metadata helpers");
const storageSource = sliceBetween("const LOCAL_DATA_SCHEMA_VERSION", "/* ================= MODÈLE DE PRÉDICTION", "local storage migration");
const normalizerSource = sliceBetween("function norm(s){", "function nameMatch(a,b){", "team-name normalizers");
const recordSource = sliceBetween("function makeRecord(o){", 'document.getElementById("btnSave")', "record creation and duplicate helpers");
const generationSource = sliceBetween("function maybeGenerate(){", "function renderShield(){", "prediction generation timestamp");
const validationSource = sliceBetween("function validateResultPayload(result){", "function resultHistorySnapshot(result,revision){", "result validation");
const resultSource = sliceBetween("function resultHistorySnapshot(result,revision){", "/* ================= HISTORIQUE ================= */", "result versioning");
assert.match(appScript,/predictedAt:currentPredictionAt/,
  "single-match saves must reuse the timestamp captured by prediction generation");
assert.match(appScript,/predictedAt, prediction:JSON\.parse\(JSON\.stringify\(pred\)\),batch/,
  "day-mode snapshots must store the time calculated for each match");

const context = vm.createContext({});
vm.runInContext(`${metadataSource}\n${normalizerSource}\n${recordSource}\n${validationSource}\n${resultSource}`, context);
context.DB = {settings:{shieldLayout:"latourou"}};

const rawKickoff = vm.runInContext('normalizeKickoffAt("2026-12-19T18:30:00+00:00")', context);
assert.equal(rawKickoff, "2026-12-19T18:30:00.000Z", "Offset-aware fixture times should be canonical UTC");
assert.equal(vm.runInContext('normalizeKickoffAt("2026-12-19T18:30:00")', context), null,
  "A timezone-free local datetime must not be treated as a confirmed UTC kickoff");
assert.equal(vm.runInContext('normalizeKickoffAt("2026-02-30T18:30:00Z")', context), null,
  "Impossible calendar dates must not be normalized into another day");
assert.equal(vm.runInContext('normalizeKickoffAt("2026-12-19T18:30:00+15:00")', context), null,
  "Impossible timezone offsets must remain unverified");
assert.equal(vm.runInContext('normalizeKickoffAt("18:30:00")', context), null,
  "TheSportsDB's time-only value must remain unverified");

const calculationInstant = "2026-12-19T17:10:00.000Z";
const created = vm.runInContext(`makeRecord({
  date:"2026-12-19",home:"ASEC Mimosas",away:"Africa Sports",competition:"Ligue 1 Côte d'Ivoire",leagueId:"civ",
  fixture:{provider:"football-data",id:12345},kickoffAt:"2026-12-19T18:30:00Z",tradition:"latourou",
  predictedAt:"${calculationInstant}",prediction:{score:[2,1]},mothers:[1,2,3,4],shield:{positions:[]}
})`, context);
assert.equal(created.calculationMode, "latourou");
assert.equal(created.algorithmVersion, "latourou-v1");
assert.equal(created.kickoffSource, "football-data");
assert.equal(created.kickoffAt, "2026-12-19T18:30:00.000Z");
assert.equal(created.predictedAt, calculationInstant, "The local prediction timestamp must come from calculation time, not record-save time");
assert.notEqual(created.predictedAt, created.createdAt, "Calculation and save timestamps must remain distinct when the save is delayed");
assert.ok(Number.isFinite(Date.parse(created.predictedAt)), "New predictions must have an ISO timestamp");
assert.equal(created.recordSchemaVersion, 2);

const generationContext=vm.createContext({
  selMothers:[1,2,3,4],currentShield:null,currentPred:null,currentPredictionAt:null,
  DB:{settings:{tradition:"latourou"}},
  document:{getElementById:()=>({classList:{add(){},remove(){}},textContent:""})},
  buildCurrentShield:()=>({positions:[]}),
  predict:()=>({computed:true}),applyLearning:value=>value,players:()=>[],
  renderShield(){},renderPred(){}
});
vm.runInContext(generationSource,generationContext);
vm.runInContext("maybeGenerate()",generationContext);
const generatedAt=vm.runInContext("currentPredictionAt",generationContext);
assert.ok(Number.isFinite(Date.parse(generatedAt)),"The timestamp must be captured by the calculation path");
vm.runInContext("selMothers=[null,null,null,null];maybeGenerate()",generationContext);
assert.equal(vm.runInContext("currentPredictionAt",generationContext),null,"Clearing the unfinished prediction must clear its calculation timestamp");

const noZone = vm.runInContext('makeRecord({date:"2026-12-19",home:"A",away:"B",kickoffAt:"18:30:00",fixture:{provider:"thesportsdb"},prediction:{}})', context);
assert.equal(noZone.kickoffAt, null, "A time without a timezone must not be marked as a verified kickoff");
assert.equal(noZone.kickoffSource, null);

const timing = JSON.parse(JSON.stringify(vm.runInContext(`({
  before:predictionTimingInfo({predictedAt:"2026-12-19T17:00:00Z",kickoffAt:"2026-12-19T18:30:00Z"}),
  after:predictionTimingInfo({predictedAt:"2026-12-19T18:30:00Z",kickoffAt:"2026-12-19T18:30:00Z"}),
  unknown:predictionTimingInfo({predictedAt:"2026-12-19T17:00:00Z",kickoffAt:null}),
  legacy:predictionTimingInfo({predictedAt:null,kickoffAt:null})
})`, context)));
assert.equal(timing.before.kind, "before");
assert.equal(timing.after.kind, "after", "A prediction at kickoff is not pre-match");
assert.equal(timing.unknown.kind, "unknown");
assert.equal(timing.legacy.kind, "unknown");

const legacy = JSON.parse(JSON.stringify(vm.runInContext(`normalizeSavedRecord({
  date:"2024-01-01",home:"Team A",away:"Team B",shieldLayout:"geoboard",
  result:{hg:1,ag:0,source:"Saisie manuelle"}
})`, context)));
assert.equal(legacy.calculationMode, "geoboard");
assert.equal(legacy.algorithmVersion, "legacy-unknown", "Old data must not be assigned a fabricated calculation version");
assert.equal(legacy.predictedAt, null, "Old data must not be assigned a fabricated prediction timestamp");
assert.equal(legacy.kickoffAt, null);
assert.equal(legacy.resultRecordedAt, null);
assert.equal(legacy.resultRevision, 1);
assert.equal(legacy.resultSourceKey, "manual");

let storedV1 = JSON.stringify({
  dataSchemaVersion:1,
  matches:[{date:"2026-12-19",home:"A",away:"B",calculationMode:"latourou",algorithmVersion:"latourou-v1",
    predictedAt:"2026-12-19T17:00:00Z",createdAt:"2026-12-19T17:10:00Z",recordSchemaVersion:1,
    result:{hg:1,ag:0,source:"Saisie manuelle"}}],
  settings:{},learned:{},learnedEvents:{},leagueCache:{}
});
const migrationWrites=[];
const storageContext=vm.createContext({
  localStorage:{
    getItem:key=>key==="geomancie_foot_latourou_v2"?storedV1:null,
    setItem:(key,value)=>{migrationWrites.push({key,value});storedV1=value;}
  }
});
vm.runInContext(storageSource,storageContext);
assert.equal(vm.runInContext("DB.dataSchemaVersion",storageContext),2);
assert.equal(migrationWrites.length,1,"A v1 database must be persisted after the v1-to-v2 normalization");
assert.equal(migrationWrites[0].key,"geomancie_foot_latourou_v2");
const migrated=JSON.parse(migrationWrites[0].value);
assert.equal(migrated.dataSchemaVersion,2);
assert.equal(migrated.matches[0].recordSchemaVersion,2);
assert.equal(migrated.matches[0].result.sourceKey,"manual");
assert.equal(migrated.matches[0].predictedAt,"2026-12-19T17:00:00.000Z");
assert.equal(migrated.matches[0].createdAt,"2026-12-19T17:10:00.000Z");

const candidate = JSON.parse(JSON.stringify(created));
const sameMatchNewProvider = {
  ...candidate,
  fixture:{provider:"api-football",id:987654},
  algorithmVersion:"latourou-v1"
};
assert.ok(vm.runInContext("findDuplicatePrediction(__candidate,[__existing])", Object.assign(context,{__candidate:sameMatchNewProvider,__existing:candidate})),
  "Same teams/date/competition should be deduplicated even when provider IDs differ");
const legacyExisting={...candidate,algorithmVersion:"legacy-unknown"};
assert.ok(vm.runInContext("findDuplicatePrediction(__candidate,[__existing])", Object.assign(context,{__candidate:candidate,__existing:legacyExisting})),
  "Legacy predictions without a known version must block a possible duplicate training row");
const differentMode={...sameMatchNewProvider,calculationMode:"geoboard",shieldLayout:"geoboard",algorithmVersion:"geoboard-v1"};
assert.equal(vm.runInContext("findDuplicatePrediction(__candidate,[__existing])", Object.assign(context,{__candidate:differentMode,__existing:candidate})), null,
  "A distinct calculation mode is an independent forecast scope");
const differentVersion={...sameMatchNewProvider,algorithmVersion:"latourou-v2"};
assert.equal(vm.runInContext("findDuplicatePrediction(__candidate,[__existing])", Object.assign(context,{__candidate:differentVersion,__existing:candidate})), null,
  "A new explicit calculation version is a distinct forecast scope");

const validate = expression => vm.runInContext(`validateResultPayload(${expression})`, context);
assert.equal(validate('{hg:2,ag:1,htHg:1,htAg:0,cornersH:5,cornersA:4}'), "", "Valid score/half-time/corners should pass");
assert.match(validate('{hg:2.5,ag:1}'), /entiers/);
assert.match(validate('{hg:2,ag:1,htHg:3,htAg:0}'), /dépasser le score final/);
assert.match(validate('{hg:2,ag:1,htHg:1,htAg:null}'), /deux scores de mi-temps/);
assert.match(validate('{hg:2,ag:1,cornersH:5,cornersA:41}'), /corners doivent être des entiers/);
assert.match(validate('{hg:-1,ag:1}'), /scores finaux/);

context.DB = {settings:{shieldLayout:"latourou"},goalBias:0,cornerBias:0,learned:{},learnedEvents:{}};
context.learnFrom = (rec,direction) => { context.lastLearnDirection=direction; };
context.evaluate = () => ({tested:true});
context.saveDB = () => { context.saved=(context.saved||0)+1; };
const resultRecord={result:null,resultRevision:0,resultHistory:[],learningApplied:false,editingResult:false};
vm.runInContext('setResult(__record,{hg:2,ag:1,source:"Saisie manuelle"})', Object.assign(context,{__record:resultRecord}));
assert.equal(resultRecord.resultRevision, 1);
assert.equal(resultRecord.result.sourceKey, "manual");
assert.equal(resultRecord.result.sourceRecordId, null);
assert.equal(resultRecord.resultRecordedAt, resultRecord.result.recordedAt);
assert.ok(Number.isFinite(Date.parse(resultRecord.resultRecordedAt)));
assert.equal(resultRecord.resultHistory.length, 0);

const priorResult=resultRecord.result;
vm.runInContext('setResult(__record,{hg:1,ag:1,source:"API-Football",sourceRecordId:123})', Object.assign(context,{__record:resultRecord}));
assert.equal(resultRecord.resultRevision, 2);
assert.equal(resultRecord.result.sourceKey, "api-football");
assert.equal(resultRecord.result.sourceRecordId, "123");
assert.equal(resultRecord.resultHistory.length, 1, "Corrections should retain a compact previous-result audit snapshot");
assert.equal(resultRecord.resultHistory[0].score[0], 2);
assert.equal(resultRecord.resultHistory[0].sourceKey, "manual");
assert.equal(priorResult.hg, 2);

const stableResult=resultRecord.result;
assert.throws(()=>vm.runInContext('setResult(__record,{hg:2.5,ag:1})', Object.assign(context,{__record:resultRecord})), /entiers/);
assert.equal(resultRecord.result, stableResult, "An invalid correction must not replace the current result");
assert.equal(resultRecord.resultRevision, 2);

console.log("Prediction data regression: OK (timestamps, calculation versions, legacy migration, kickoff validation, duplicates and result checks)");
