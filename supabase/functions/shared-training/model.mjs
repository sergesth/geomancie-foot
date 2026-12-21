import {CALCULATION_VERSIONS,deriveShieldFigures} from "./validation.mjs";

export const SHARED_CALCULATION_PROFILE = "shared-baseline-v1";

// Keep these parameters aligned with FIGURES and TRADITIONS in index.html.
// Shared records use zero personal-learning offsets so the same sources, mode,
// tradition and algorithm version always produce the same stored forecast.
const FIGURE_FEATURES = [
  {force:0,buts:0.6,violence:0.0,stability:1.0},
  {force:-1,buts:0.4,violence:0.1,stability:0.6},
  {force:0.5,buts:0.9,violence:0.0,stability:0.7},
  {force:2,buts:1.6,violence:0.1,stability:0.4},
  {force:0.5,buts:1.0,violence:1.0,stability:0.1},
  {force:1.5,buts:1.3,violence:0.1,stability:0.3},
  {force:0,buts:0.9,violence:0.1,stability:0.8},
  {force:1,buts:1.1,violence:0.2,stability:0.3},
  {force:1.5,buts:1.3,violence:0.0,stability:0.3},
  {force:-1.5,buts:0.3,violence:0.2,stability:0.9},
  {force:-1,buts:0.5,violence:0.1,stability:0.4},
  {force:0.5,buts:0.9,violence:0.0,stability:0.6},
  {force:1,buts:1.0,violence:0.1,stability:0.4},
  {force:0.5,buts:1.0,violence:1.0,stability:0.1},
  {force:-1,buts:0.5,violence:0.2,stability:0.3},
  {force:0.5,buts:1.1,violence:0.3,stability:0.0}
];

const TRADITIONS = {
  latourou:{
    homeAtk:[0,12,1,3],awayAtk:[6,13,7],judge:14,homeGoals:[1,0,3],awayGoals:[7,6],ht:[4,12,0],
    cornersH:[8,10,2,4,0,11],cornersA:[8,10,7,4,6,11],block:[5,11],viol:[15,14]
  },
  classique:{
    homeAtk:[12,0],awayAtk:[13,1],judge:14,homeGoals:[12,0],awayGoals:[13,1],ht:[12,13],
    cornersH:[8,10,12],cornersA:[8,10,13],block:[5,11],viol:[15,14]
  },
  maisons12:{
    homeAtk:[0,4,12],awayAtk:[6,10,13],judge:14,homeGoals:[0,4],awayGoals:[6,10],ht:[4,0],
    cornersH:[8,2,10,0],cornersA:[8,6,10,4],block:[5,11],viol:[15,14]
  }
};
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const sum=(positions, indices, key)=>indices.reduce((total,index)=>total+FIGURE_FEATURES[positions[index]][key],0);
const mean=(positions, indices, key)=>sum(positions,indices,key)/indices.length;
const max=(positions, indices, key)=>Math.max(...indices.map(index=>FIGURE_FEATURES[positions[index]][key]));
function poisson(k,lambda){
  let probability=Math.exp(-lambda);
  for(let i=1;i<=k;i++) probability*=lambda/i;
  return probability;
}
function gridStats(lambdaHome,lambdaAway){
  let best={home:0,away:0,probability:-1},homeWin=0,draw=0,awayWin=0,over25=0,btts=0;
  for(let home=0;home<=6;home++) for(let away=0;away<=6;away++){
    const probability=poisson(home,lambdaHome)*poisson(away,lambdaAway);
    if(probability>best.probability) best={home,away,probability};
    if(home>away) homeWin+=probability;
    else if(home===away) draw+=probability;
    else awayWin+=probability;
    if(home+away>2.5) over25+=probability;
    if(home>0&&away>0) btts+=probability;
  }
  return {best,homeWin,draw,awayWin,over25,btts};
}

function decodeFigure(code){
  return code.split("").reduce((value,line)=>(value<<1)|(line==="1"?1:0),0);
}

export function computeSharedForecast(calculation){
  if(!calculation||typeof calculation!=="object") throw new TypeError("A normalized calculation input is required");
  const mode=calculation.calculation_mode;
  const traditionId=calculation.tradition;
  const tradition=TRADITIONS[traditionId];
  const sourceFigures=calculation.source_figures;
  if(!["latourou","geoboard"].includes(mode)||!tradition
      ||calculation.algorithm_version!==CALCULATION_VERSIONS[mode]){
    throw new TypeError("Calculation mode, tradition and version must be validated before the shared model runs");
  }
  const derived=deriveShieldFigures(sourceFigures,mode);
  if(!derived||calculation.start_code!==derived.startCode
      ||!Array.isArray(calculation.shield_figures)
      ||calculation.shield_figures.length!==16
      ||calculation.shield_figures.some((figure,index)=>figure!==derived.shieldFigures[index])){
    throw new TypeError("Source figures, start code and derived shield must agree");
  }
  const shieldFigures=derived.shieldFigures;
  const positions=shieldFigures.map(decodeFigure);
  if(positions.some(index=>!Number.isInteger(index)||index<0||index>=FIGURE_FEATURES.length)){
    throw new TypeError("Invalid derived shield figures");
  }

  const judge=FIGURE_FEATURES[positions[tradition.judge]];
  const homePower=1.25+sum(positions,tradition.homeAtk,"force")*0.32+judge.force*0.12;
  const awayPower=1.25+sum(positions,tradition.awayAtk,"force")*0.32+judge.force*0.12;
  const drawTendency=(mean(positions,tradition.homeAtk,"stability")+mean(positions,tradition.awayAtk,"stability"))/2
    +judge.stability*0.5-sum(positions,tradition.block,"buts")*0.05;
  let probabilityHome=Math.exp(homePower),probabilityAway=Math.exp(awayPower),probabilityDraw=Math.exp(0.55+drawTendency*0.45);
  const probabilityTotal=probabilityHome+probabilityAway+probabilityDraw;
  probabilityHome/=probabilityTotal;
  probabilityAway/=probabilityTotal;
  probabilityDraw/=probabilityTotal;

  const expectedGoalsHome=clamp(0.55+sum(positions,tradition.homeGoals,"buts")*0.38+judge.buts*0.12,0.15,4.4);
  const expectedGoalsAway=clamp(0.55+sum(positions,tradition.awayGoals,"buts")*0.38+judge.buts*0.12,0.15,4.4);
  const fullTime=gridStats(expectedGoalsHome,expectedGoalsAway);
  const halftimeFactor=clamp(0.45+sum(positions,tradition.ht,"force")*0.02,0.25,0.65);
  const halftime=gridStats(expectedGoalsHome*halftimeFactor,expectedGoalsAway*halftimeFactor);

  const expectedCornersHome=clamp(3.7+sum(positions,tradition.cornersH,"buts")*0.20+sum(positions,tradition.cornersH,"force")*0.08,1,13);
  const expectedCornersAway=clamp(3.7+sum(positions,tradition.cornersA,"buts")*0.20+sum(positions,tradition.cornersA,"force")*0.08,1,13);
  const expectedCornersTotal=expectedCornersHome+expectedCornersAway;
  let cornersAtMostNine=0;
  for(let goals=0;goals<=9;goals++) cornersAtMostNine+=poisson(goals,expectedCornersTotal);
  const probabilityCornersOver95=1-cornersAtMostNine;

  const violence=Math.max(max(positions,tradition.viol,"violence"),max(positions,tradition.homeAtk,"violence"),max(positions,tradition.awayAtk,"violence"));
  const predictedOutcome=probabilityHome>=probabilityDraw&&probabilityHome>=probabilityAway
    ?"home":probabilityAway>=probabilityDraw?"away":"draw";

  return {
    calculation_mode:mode,
    tradition:traditionId,
    algorithm_version:calculation.algorithm_version,
    calculation_profile:SHARED_CALCULATION_PROFILE,
    start_code:mode==="geoboard"?calculation.start_code:null,
    source_figures:[...sourceFigures],
    shield_figures:[...shieldFigures],
    predicted_outcome:predictedOutcome,
    predicted_home_score:fullTime.best.home,
    predicted_away_score:fullTime.best.away,
    predicted_ht_home:halftime.best.home,
    predicted_ht_away:halftime.best.away,
    probability_home:probabilityHome,
    probability_draw:probabilityDraw,
    probability_away:probabilityAway,
    predicted_first_goal_team:probabilityHome>=probabilityAway?"home":"away",
    expected_goals_home:expectedGoalsHome,
    expected_goals_away:expectedGoalsAway,
    probability_over_25:fullTime.over25,
    probability_btts:fullTime.btts,
    expected_corners_home:expectedCornersHome,
    expected_corners_away:expectedCornersAway,
    probability_corners_over_95:probabilityCornersOver95,
    probability_red_card:clamp(0.10+violence*0.30,0,0.85),
    probability_penalty:clamp(0.22+violence*0.12,0,0.8)
  };
}
