#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {fileURLToPath} from "node:url";
import {computeSharedForecast,SHARED_CALCULATION_PROFILE} from "../functions/shared-training/model.mjs";
import {deriveShieldFigures} from "../functions/shared-training/validation.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const appScript=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(appScript,"The application inline model must exist");
function sliceBetween(startNeedle,endNeedle,label){
  const start=appScript.indexOf(startNeedle),end=appScript.indexOf(endNeedle,start);
  assert.ok(start>=0&&end>start,`Could not locate ${label} in index.html`);
  return appScript.slice(start,end);
}
const figureSource=sliceBetween("const FIGURES = [","/* ================= LES 16 MAISONS","figure feature table");
const traditionSource=sliceBetween("const TRADITIONS = {","/* ================= LIGUES","tradition table");
const appModelSource=sliceBetween("function poisson(k, lam)","function learnedProbs(sh)","prediction formula");
const reference=vm.createContext({DB:{goalBias:0,cornerBias:0,learnedEvents:{}}});
vm.runInContext(`${figureSource}\n${traditionSource}\n${appModelSource}\nthis.__appPredict=predict;`,reference);

const sourceSets=[
  ["2111","2212","2211","1122"],
  ["1111","2222","1212","2121"],
  ["1121","2211","1211","2122"],
  ["2222","1112","2122","1211"]
];
const traditions=["latourou","classique","maisons12"];
const modes=["latourou","geoboard"];
let comparisons=0;
const close=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<1e-12,`${label}: ${actual} != ${expected}`);
for(const sourceFigures of sourceSets){
  for(const mode of modes){
    const derived=deriveShieldFigures(sourceFigures,mode);
    assert.ok(derived,`Could not derive ${mode} shield for ${sourceFigures.join(",")}`);
    const positions=derived.shieldFigures.map(code=>code.split("").reduce((n,digit)=>(n<<1)|(digit==="1"?1:0),0));
    for(const tradition of traditions){
      const shared=computeSharedForecast({
        calculation_mode:mode,
        tradition,
        algorithm_version:mode==="latourou"?"latourou-v1":"geoboard-v1",
        start_code:derived.startCode,
        source_figures:sourceFigures,
        shield_figures:derived.shieldFigures
      });
      const local=reference.__appPredict({positions},tradition,[],[]);
      assert.equal(shared.calculation_profile,SHARED_CALCULATION_PROFILE);
      assert.equal(shared.predicted_outcome,local.winner);
      assert.deepEqual([shared.predicted_home_score,shared.predicted_away_score],Array.from(local.score));
      assert.deepEqual([shared.predicted_ht_home,shared.predicted_ht_away],Array.from(local.htScore));
      assert.equal(shared.predicted_first_goal_team,local.scorers.firstTeam);
      close(shared.probability_home,local.probs.home,"home probability");
      close(shared.probability_draw,local.probs.draw,"draw probability");
      close(shared.probability_away,local.probs.away,"away probability");
      close(shared.expected_goals_home,local.lamH,"home expected goals");
      close(shared.expected_goals_away,local.lamA,"away expected goals");
      close(shared.probability_over_25,local.over25,"over 2.5");
      close(shared.probability_btts,local.btts,"both teams score");
      close(shared.expected_corners_home,local.corners.home,"home corners");
      close(shared.expected_corners_away,local.corners.away,"away corners");
      close(shared.probability_corners_over_95,local.corners.over,"over 9.5 corners");
      close(shared.probability_red_card,local.events.redCard,"red-card probability");
      close(shared.probability_penalty,local.events.penalty,"penalty probability");
      assert.deepEqual(shared.shield_figures,derived.shieldFigures);
      comparisons++;
    }
  }
}

console.log(`Shared baseline model regression: OK (${comparisons} mode/tradition/source cases match index.html with personal learning offsets set to zero)`);
