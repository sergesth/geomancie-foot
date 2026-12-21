export const SHARED_CALCULATION_PROFILE:"shared-baseline-v1";

export type SharedCalculationInput = {
  calculation_mode:"latourou"|"geoboard";
  tradition:"latourou"|"classique"|"maisons12";
  algorithm_version:"latourou-v1"|"geoboard-v1";
  start_code:number|null;
  source_figures:string[];
  shield_figures:string[];
};
export type SharedForecast = SharedCalculationInput & {
  calculation_profile:"shared-baseline-v1";
  predicted_outcome:"home"|"draw"|"away";
  predicted_home_score:number;
  predicted_away_score:number;
  predicted_ht_home:number;
  predicted_ht_away:number;
  probability_home:number;
  probability_draw:number;
  probability_away:number;
  predicted_first_goal_team:"home"|"away";
  expected_goals_home:number;
  expected_goals_away:number;
  probability_over_25:number;
  probability_btts:number;
  expected_corners_home:number;
  expected_corners_away:number;
  probability_corners_over_95:number;
  probability_red_card:number;
  probability_penalty:number;
};

export function computeSharedForecast(calculation:SharedCalculationInput):SharedForecast;
