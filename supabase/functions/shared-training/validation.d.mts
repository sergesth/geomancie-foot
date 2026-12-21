export const CONSENT_VERSION:"shared-training-v1";
export const API_FOOTBALL_SOURCE:"api-football";
export const CALCULATION_VERSIONS:Readonly<{latourou:"latourou-v1"; geoboard:"geoboard-v1"}>;

export type ValidationFailure = {ok:false; code:string; message:string};
export type ValidationSuccess<T> = {ok:true; value:T};
export type ValidationResult<T> = ValidationFailure | ValidationSuccess<T>;

export type NormalizedForecast = {
  calculation_mode:"latourou"|"geoboard";
  tradition:"latourou"|"classique"|"maisons12";
  algorithm_version:"latourou-v1"|"geoboard-v1";
  start_code:number|null;
  source_figures:string[];
  shield_figures:string[];
};
export type NormalizedMatch = {
  canonical_key:string;
  match_date:string;
  kickoff_at:string;
  competition_code:string;
  competition_name:string;
  country:string|null;
  home_team:string;
  away_team:string;
  schedule_source:"api-football";
  source_fixture_id:string;
};
export type DerivedShield = {shieldFigures:string[]; startCode:number|null};
export function deriveShieldFigures(sourceFigures:string[], mode:"latourou"|"geoboard"):DerivedShield|null;

export type NormalizedResult = {
  home_score:number;
  away_score:number;
  halftime_home:number|null;
  halftime_away:number|null;
  corners_home:number|null;
  corners_away:number|null;
  first_goal_team:"home"|"away"|null;
  red_card_occurred:boolean|null;
  penalty_occurred:boolean|null;
  events_complete:boolean;
};

export function validateConsentRequest(body:unknown):ValidationResult<{
  accept:boolean;
  consentVersion:"shared-training-v1"|null;
}>;
export function validateForecastRequest(body:unknown):ValidationResult<{
  fixtureId:string;
  forecast:NormalizedForecast;
}>;
export function validateResultSyncRequest(body:unknown):ValidationResult<{fixtureId:string}>;
export function normalizeOffsetTimestamp(value:unknown):string|null;
export function verifiedApiFootballMatch(row:unknown, requestedFixtureId:string, nowMs?:number):ValidationResult<NormalizedMatch>;
export function verifiedApiFootballResult(row:unknown, requestedFixtureId:string):ValidationResult<NormalizedResult>;
