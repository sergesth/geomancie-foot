#!/usr/bin/env node
"use strict";

// Static guardrails only. This does not parse or execute PostgreSQL; run the
// integration scenarios in tests/README.md against a disposable Supabase project.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const migrationPath = path.join(__dirname, "..", "migrations", "20261218000000_shared_training.sql");
assert.match(path.basename(migrationPath), /^\d{14}_[a-z0-9_]+\.sql$/,
  "migration filename must follow the Supabase CLI timestamp convention");
const sql = fs.readFileSync(migrationPath, "utf8");
const compact = sql.replace(/\s+/g, " ").toLowerCase();

const configPath = path.join(__dirname, "..", "config.toml");
const config = fs.readFileSync(configPath, "utf8");
assert.match(config, /\[functions\.shared-training\][\s\S]*?verify_jwt\s*=\s*true/,
  "shared-training must retain Supabase's JWT gateway verification");

assert.match(compact, /begin;.*commit;/, "migration should be transactional");
assert.match(compact, /canonical_key text not null unique/, "canonical fixture deduplication is required");
assert.match(compact, /unique \(source, source_fixture_id\)/, "provider fixture IDs must be unique");
assert.match(compact, /schedule_source text check \(schedule_source in \('api-football','football-data','thesportsdb'\)\)/,
  "only an allow-listed provider can attest to a kickoff schedule");
assert.match(compact, /schedule_verified_at timestamptz/,
  "the server-side schedule verification timestamp must be recorded");
assert.match(compact, /check \(\(schedule_source is null\) = \(schedule_verified_at is null\)\)/,
  "schedule source and verification timestamp must be paired");
assert.match(compact, /algorithm_version text not null/, "calculation version must be explicit");
assert.match(compact, /v_algorithm_version = 'latourou-v1'/,
  "the shared intake must accept only the registered Latourou version");
assert.match(compact, /v_algorithm_version = 'geoboard-v1'/,
  "the shared intake must accept only the registered GEOBOARD version");
assert.match(compact, /v_calculation_profile is distinct from 'shared-baseline-v1'/,
  "the SQL intake must pin the reproducible shared calculation profile");
assert.match(compact, /f\.calculation_profile/,
  "the training export must preserve the calculation profile for comparisons");
assert.match(compact, /provider fixture ids do not match the canonical match key/,
  "the provider fixture ID and canonical key must agree");
assert.match(compact, /predicted_at timestamptz not null/, "a dedicated prediction timestamp is required");
assert.match(compact, /kickoff_at_snapshot timestamptz not null/, "the schedule used for pre-kickoff validation must be snapshotted");
assert.match(compact, /calculation_profile text not null check \(calculation_profile = 'shared-baseline-v1'\)/,
  "the shared baseline calculation profile must be explicit and pinned");
assert.match(compact, /unique \(match_id, contributor_id, calculation_mode, tradition, algorithm_version, calculation_profile\)/,
  "duplicate forecast submissions must be rejected within a reproducible calculation profile");
assert.match(compact, /source_figures text\[\] not null[\s\S]*?cardinality\(source_figures\) = 4/,
  "four valid source figures must be stored");
assert.match(compact, /cardinality\(shield_figures\) = 16/, "all sixteen shield figures must be stored");
assert.match(compact, /start_code is not null and start_code between 1 and 16/,
  "GEOBOARD start codes must be bounded and non-null");
assert.match(compact, /contribution_consents c[\s\S]*?explicit opt-in is required/,
  "forecast insertion must require opt-in");
assert.match(compact, /v_now := clock_timestamp\(\)/, "prediction timestamps must use database wall-clock time");
assert.match(compact, /before insert or update on public\.forecasts/,
  "forecast inserts and updates must be guarded");
assert.match(compact, /shared forecasts are immutable/, "forecast snapshots must not be editable");
assert.match(compact, /m\.actual_kickoff_at is not null[\s\S]*?f\.predicted_at < m\.actual_kickoff_at/,
  "training export must require a confirmed actual kickoff after the forecast");
assert.doesNotMatch(compact, /f\.predicted_at < coalesce\(m\.actual_kickoff_at/,
  "the scheduled kickoff must not be substituted for a missing actual kickoff in training export");
assert.match(compact, /v_schedule_verified_at < v_now - interval '15 minutes'/,
  "pre-kickoff collection must reject stale provider schedules");
assert.match(compact, /c\.consent_version = 'shared-training-v1'/,
  "the trigger must require the current explicit consent version");
assert.match(compact, /verification_status in \('community_verified','provider_verified'\)/,
  "unverified outcomes must not enter training export");
assert.match(compact, /revoke all on function public\.get_training_samples\(text, text, date, integer\) from public, anon, authenticated;/,
  "training export must not be callable from browser roles");
assert.match(compact, /grant execute on function public\.get_training_samples\(text, text, date, integer\) to service_role;/,
  "training export must be reserved for server-side service role");
assert.match(compact, /alter table public\.matches enable row level security;/,
  "row level security must remain enabled");
assert.doesNotMatch(compact, /grant execute on function public\.get_training_samples\([^;]+ to anon\b/,
  "public browser access to training export is not permitted");
for (const [signature, label] of [
  ["record_contribution_consent(uuid, text)", "consent recording"],
  ["submit_shared_forecast(uuid, jsonb, jsonb, text)", "forecast intake"],
  ["record_verified_result(text, text, smallint, smallint, smallint, smallint, smallint, smallint, text, boolean, boolean, boolean)", "verified result intake"]
]) {
  const escaped = signature.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.match(compact, new RegExp(`revoke all on function public\\.${escaped} from public, anon, authenticated;`),
    `${label} must not be callable by browser roles`);
  assert.match(compact, new RegExp(`grant execute on function public\\.${escaped} to service_role;`),
    `${label} must be callable by the server role`);
}
assert.match(compact, /create or replace function public\.submit_shared_forecast\(/,
  "a transactional shared-forecast intake function is required");
assert.match(compact, /create or replace function public\.record_verified_result\(/,
  "server-verified results must enter through a protected database function");
assert.match(compact, /grant execute on function public\.delete_my_shared_contributions\(\) to authenticated;/,
  "authenticated contributors need a scoped withdrawal path");

const edgePath = path.join(__dirname, "..", "functions", "shared-training", "index.ts");
const edge = fs.readFileSync(edgePath, "utf8");
assert.match(edge, /async function authenticate\(request:Request\)/,
  "the Edge Function must validate the Supabase Auth session");
assert.match(edge, /API_FOOTBALL_SERVER_KEY/,
  "the provider credential must be read from server environment only");
assert.match(edge, /computeSharedForecast\(checked\.value\.forecast\)/,
  "the server must recompute the shared baseline instead of trusting client predictions");
assert.match(edge, /p_forecast:canonicalForecast/,
  "only server-computed model output may be sent to the SQL intake function");
assert.match(edge, /SUPABASE_PUBLISHABLE_KEYS/,
  "the Edge Function should support current Supabase publishable API keys");
assert.match(edge, /SUPABASE_SECRET_KEYS/,
  "the Edge Function should support current Supabase secret API keys");
assert.match(edge, /if \(credential\.legacyJwt\) headers\.Authorization=`Bearer \$\{credential\.key\}`/,
  "only legacy JWT service keys should be sent as bearer tokens");
assert.doesNotMatch(edge, /console\.(?:log|error)\([^\n]*(?:token|apiKey|serviceRoleKey)/i,
  "request secrets must not be written to logs");

// Static RPC contract checks: confirm that Edge Function JSON argument names
// match SQL function parameters, and that every calculated forecast field is
// present in both the server model and the SQL intake mapping.
function sqlFunctionBlock(name) {
  const marker = `create or replace function public.${name}(`;
  const start = compact.indexOf(marker);
  assert.notEqual(start, -1, `SQL function ${name} must exist`);
  const end = compact.indexOf("$$;", start);
  assert.notEqual(end, -1, `SQL function ${name} must terminate`);
  return compact.slice(start, end + 3);
}
function edgeRpcArguments(name) {
  const marker = `callRpc("${name}",`;
  const callStart = edge.indexOf(marker);
  assert.notEqual(callStart, -1, `Edge Function must call RPC ${name}`);
  const objectStart = edge.indexOf("{", callStart);
  const objectEnd = edge.indexOf("});", objectStart);
  assert.ok(objectStart > callStart && objectEnd > objectStart, `RPC ${name} payload must be an object`);
  return [...edge.slice(objectStart, objectEnd).matchAll(/\b(p_[a-z0-9_]+)\s*:/g)]
    .map(item => item[1]).sort();
}
function sqlRpcArguments(name) {
  const block = sqlFunctionBlock(name);
  const signatureEnd = block.indexOf(") returns");
  assert.ok(signatureEnd > 0, `SQL function ${name} must declare return type`);
  const signature = block.slice(0, signatureEnd);
  return [...signature.matchAll(/\b(p_[a-z0-9_]+)\s+(?:uuid|jsonb|text|smallint|boolean|date|integer)\b/g)]
    .map(item => item[1]).sort();
}
for (const name of ["record_contribution_consent", "submit_shared_forecast", "record_verified_result"]) {
  assert.deepEqual(edgeRpcArguments(name), sqlRpcArguments(name),
    `Edge Function arguments for ${name} must match its SQL RPC signature`);
}
assert.match(edge, /rpc\/delete_my_shared_contributions/,
  "withdrawal must call the protected SQL withdrawal RPC");

const modelPath = path.join(__dirname, "..", "functions", "shared-training", "model.mjs");
const model = fs.readFileSync(modelPath, "utf8");
const forecastRpc = sqlFunctionBlock("submit_shared_forecast");
const sharedForecastFields = [
  "calculation_mode", "tradition", "algorithm_version", "calculation_profile", "start_code",
  "source_figures", "shield_figures", "predicted_outcome", "predicted_home_score", "predicted_away_score",
  "predicted_ht_home", "predicted_ht_away", "probability_home", "probability_draw", "probability_away",
  "predicted_first_goal_team", "expected_goals_home", "expected_goals_away", "probability_over_25",
  "probability_btts", "expected_corners_home", "expected_corners_away", "probability_corners_over_95",
  "probability_red_card", "probability_penalty"
];
for (const field of sharedForecastFields) {
  assert.match(model, new RegExp(`\\b${field}\\s*:`), `shared model must calculate ${field}`);
  assert.match(forecastRpc, new RegExp(`p_forecast\\s*->>?\\s*'${field}'`),
    `SQL intake must map shared model field ${field}`);
}

const validationPath = path.join(__dirname, "..", "functions", "shared-training", "validation.mjs");
const validation = fs.readFileSync(validationPath, "utf8");
const matchStart = validation.indexOf("export function verifiedApiFootballMatch");
const matchEnd = validation.indexOf("function numericProviderScore", matchStart);
assert.ok(matchStart >= 0 && matchEnd > matchStart, "normalized provider match payload must exist");
const normalizedMatch = validation.slice(matchStart, matchEnd);
const matchRpc = sqlFunctionBlock("submit_shared_forecast");
for (const field of [
  "canonical_key", "match_date", "kickoff_at", "competition_code", "competition_name",
  "country", "home_team", "away_team", "schedule_source", "source_fixture_id"
]) {
  assert.match(normalizedMatch, new RegExp(`\\b${field}\\s*(?::|,)`), `verified provider payload must include ${field}`);
  assert.match(matchRpc, new RegExp(`p_match\\s*->>\\s*'${field}'`),
    `SQL intake must consume verified provider field ${field}`);
}

console.log("Shared training schema contract: OK (static SQL/RPC/model mappings; PostgreSQL not executed)");
