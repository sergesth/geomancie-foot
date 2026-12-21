-- Shared training dataset for Geomancie Foot (Supabase / PostgreSQL)
-- Apply in a new Supabase project using the SQL Editor or Supabase CLI.
-- IMPORTANT: browser clients must never receive the service_role key.

begin;

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  canonical_key text not null unique check (length(trim(canonical_key)) between 1 and 240),
  match_date date not null,
  kickoff_at timestamptz,
  actual_kickoff_at timestamptz,
  schedule_source text check (schedule_source in ('api-football','football-data','thesportsdb')),
  schedule_verified_at timestamptz,
  competition_code text,
  competition_name text not null check (length(trim(competition_name)) between 1 and 160),
  country text,
  home_team text not null check (length(trim(home_team)) between 1 and 120),
  away_team text not null check (length(trim(away_team)) between 1 and 120),
  created_at timestamptz not null default now(),
  check (home_team <> away_team),
  check ((schedule_source is null) = (schedule_verified_at is null))
);

-- Provider IDs are kept separately so API-Football, football-data.org and
-- TheSportsDB can point to one canonical match without duplicating forecasts.
create table if not exists public.match_sources (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  source text not null check (source in ('api-football','football-data','thesportsdb')),
  source_fixture_id text not null check (length(trim(source_fixture_id)) between 1 and 100),
  competition_name text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (source, source_fixture_id)
);

create table if not exists public.contribution_consents (
  contributor_id uuid primary key references auth.users(id) on delete cascade,
  consent_version text not null check (length(trim(consent_version)) between 1 and 40),
  consented_at timestamptz not null default now()
);

create table if not exists public.forecasts (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  contributor_id uuid not null references auth.users(id) on delete cascade,
  calculation_mode text not null check (calculation_mode in ('latourou','geoboard')),
  tradition text not null check (tradition in ('latourou','classique','maisons12')),
  algorithm_version text not null check (length(trim(algorithm_version)) between 1 and 64),
  calculation_profile text not null check (calculation_profile = 'shared-baseline-v1'),
  start_code smallint,
  source_figures text[] not null,
  shield_figures text[] not null,
  predicted_outcome text not null check (predicted_outcome in ('home','draw','away')),
  predicted_home_score smallint not null check (predicted_home_score between 0 and 20),
  predicted_away_score smallint not null check (predicted_away_score between 0 and 20),
  predicted_ht_home smallint check (predicted_ht_home between 0 and 20),
  predicted_ht_away smallint check (predicted_ht_away between 0 and 20),
  probability_home numeric(6,5) not null check (probability_home between 0 and 1),
  probability_draw numeric(6,5) not null check (probability_draw between 0 and 1),
  probability_away numeric(6,5) not null check (probability_away between 0 and 1),
  predicted_first_goal_team text check (predicted_first_goal_team in ('home','away')),
  expected_goals_home numeric(6,3) check (expected_goals_home between 0 and 10),
  expected_goals_away numeric(6,3) check (expected_goals_away between 0 and 10),
  probability_over_25 numeric(6,5) check (probability_over_25 between 0 and 1),
  probability_btts numeric(6,5) check (probability_btts between 0 and 1),
  expected_corners_home numeric(6,3) check (expected_corners_home between 0 and 30),
  expected_corners_away numeric(6,3) check (expected_corners_away between 0 and 30),
  probability_corners_over_95 numeric(6,5) check (probability_corners_over_95 between 0 and 1),
  probability_red_card numeric(6,5) check (probability_red_card between 0 and 1),
  probability_penalty numeric(6,5) check (probability_penalty between 0 and 1),
  predicted_at timestamptz not null default clock_timestamp(),
  kickoff_at_snapshot timestamptz not null,
  created_at timestamptz not null default now(),
  check (
    cardinality(source_figures) = 4
    and array_to_string(source_figures, ',') ~ '^([12]{4},){3}[12]{4}$'
  ),
  check (
    cardinality(shield_figures) = 16
    and array_to_string(shield_figures, ',') ~ '^([12]{4},){15}[12]{4}$'
  ),
  check (
    abs((probability_home + probability_draw + probability_away) - 1) <= 0.02
  ),
  check (
    (calculation_mode = 'geoboard' and start_code is not null and start_code between 1 and 16)
    or (calculation_mode = 'latourou' and start_code is null)
  ),
  unique (match_id, contributor_id, calculation_mode, tradition, algorithm_version, calculation_profile)
);

create table if not exists public.result_observations (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  contributor_id uuid references auth.users(id) on delete cascade,
  source text not null check (source in ('api-football','football-data','thesportsdb','manual','community')),
  source_record_id text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','community_verified','provider_verified','rejected')),
  home_score smallint not null check (home_score between 0 and 20),
  away_score smallint not null check (away_score between 0 and 20),
  halftime_home smallint check (halftime_home between 0 and 20),
  halftime_away smallint check (halftime_away between 0 and 20),
  corners_home smallint check (corners_home between 0 and 40),
  corners_away smallint check (corners_away between 0 and 40),
  first_goal_team text check (first_goal_team in ('home','away')),
  red_card_occurred boolean,
  penalty_occurred boolean,
  events_complete boolean not null default false,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  check (
    (verification_status in ('pending','rejected') and verified_at is null)
    or (verification_status in ('community_verified','provider_verified') and verified_at is not null)
  ),
  check ((halftime_home is null or halftime_home <= home_score)
     and (halftime_away is null or halftime_away <= away_score)),
  check (verification_status <> 'provider_verified'
     or source in ('api-football','football-data','thesportsdb')),
  check (verification_status <> 'community_verified'
     or source in ('manual','community')),
  check (source not in ('api-football','football-data','thesportsdb')
     or source_record_id is not null)
);

create unique index if not exists result_observations_source_record_unique
  on public.result_observations (match_id, source, source_record_id)
  where source_record_id is not null;

create unique index if not exists result_observations_one_manual_per_contributor
  on public.result_observations (match_id, contributor_id)
  where contributor_id is not null and source in ('manual','community');

create index if not exists matches_date_idx on public.matches (match_date, competition_name);
create index if not exists forecasts_match_mode_idx on public.forecasts (match_id, calculation_mode, algorithm_version);
create index if not exists results_verified_match_idx on public.result_observations (match_id, verification_status, verified_at desc);

-- Enforce pre-kickoff collection using the database clock. A client cannot
-- backdate a forecast to make a post-match prediction look pre-match.
create or replace function public.guard_forecast_before_kickoff()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_kickoff timestamptz;
  v_actual_kickoff timestamptz;
  v_schedule_verified_at timestamptz;
  v_now timestamptz;
begin
  if tg_op = 'UPDATE' then
    raise exception 'Shared forecasts are immutable; submit a distinct version instead';
  end if;

  if not exists (
    select 1 from public.contribution_consents c
    where c.contributor_id = new.contributor_id
      and c.consent_version = 'shared-training-v1'
  ) then
    raise exception 'Explicit opt-in is required before sharing a forecast';
  end if;

  select m.kickoff_at, m.actual_kickoff_at, m.schedule_verified_at
    into v_kickoff, v_actual_kickoff, v_schedule_verified_at
  from public.matches m
  where m.id = new.match_id;

  if v_kickoff is null or v_schedule_verified_at is null then
    raise exception 'Shared forecasts require a server-verified kickoff timestamp';
  end if;

  -- Capture database wall-clock time inside the trigger and snapshot the
  -- schedule used for validation. Incoming client timestamps are ignored.
  v_now := clock_timestamp();
  new.predicted_at := v_now;
  new.kickoff_at_snapshot := v_kickoff;
  new.created_at := v_now;

  if v_schedule_verified_at < v_now - interval '15 minutes'
     or v_schedule_verified_at > v_now + interval '30 seconds' then
    raise exception 'The server-verified fixture schedule is stale';
  end if;

  if v_now >= v_kickoff
     or (v_actual_kickoff is not null and v_now >= v_actual_kickoff) then
    raise exception 'A shared forecast must be submitted before kickoff';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_forecast_before_kickoff() from public, anon, authenticated;
create trigger forecasts_pre_kickoff_guard
  before insert or update on public.forecasts
  for each row execute function public.guard_forecast_before_kickoff();

-- Edge Function-only consent write; user identity is verified from Auth before
-- the server passes this UUID. Consent version is pinned server-side.
create or replace function public.record_contribution_consent(
  p_contributor_id uuid,
  p_consent_version text
)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_consented_at timestamptz;
begin
  if p_contributor_id is null then
    raise exception 'Authenticated contributor required' using errcode = '42501';
  end if;
  if p_consent_version <> 'shared-training-v1' then
    raise exception 'Unsupported consent version' using errcode = '22023';
  end if;
  insert into public.contribution_consents (contributor_id, consent_version, consented_at)
  values (p_contributor_id, p_consent_version, clock_timestamp())
  on conflict (contributor_id) do update
    set consent_version = excluded.consent_version,
        consented_at = excluded.consented_at
  returning consented_at into v_consented_at;
  return v_consented_at;
end;
$$;

revoke all on function public.record_contribution_consent(uuid, text) from public, anon, authenticated;
grant execute on function public.record_contribution_consent(uuid, text) to service_role;

-- Transactional forecast intake. The Edge Function must verify the provider
-- fixture first; this function accepts only that server-produced normalized
-- payload and never receives a user's personal provider API key.
create or replace function public.submit_shared_forecast(
  p_contributor_id uuid,
  p_match jsonb,
  p_forecast jsonb,
  p_source_fixture_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_match_id uuid;
  v_forecast_id uuid;
  v_existing_match_id uuid;
  v_source text := p_match->>'schedule_source';
  v_mode text := p_forecast->>'calculation_mode';
  v_tradition text := p_forecast->>'tradition';
  v_algorithm_version text := p_forecast->>'algorithm_version';
  v_calculation_profile text := p_forecast->>'calculation_profile';
  v_kickoff timestamptz := nullif(p_match->>'kickoff_at','')::timestamptz;
  v_now timestamptz := clock_timestamp();
begin
  if p_contributor_id is null then
    raise exception 'Authenticated contributor required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.contribution_consents c
    where c.contributor_id = p_contributor_id
      and c.consent_version = 'shared-training-v1'
  ) then
    raise exception 'Explicit opt-in is required before sharing a forecast' using errcode = '42501';
  end if;
  if v_source is null or v_source not in ('api-football','football-data','thesportsdb')
     or p_source_fixture_id is null or length(trim(p_source_fixture_id)) not between 1 and 100 then
    raise exception 'Server-verified fixture source and ID required' using errcode = '22023';
  end if;
  if v_kickoff is null or v_kickoff <= v_now then
    raise exception 'Fixture must have a future, timezone-aware kickoff' using errcode = '22023';
  end if;
  if v_mode is null or v_algorithm_version is null
     or v_calculation_profile is distinct from 'shared-baseline-v1'
     or not ((v_mode = 'latourou' and v_algorithm_version = 'latourou-v1')
          or (v_mode = 'geoboard' and v_algorithm_version = 'geoboard-v1')) then
    raise exception 'Unsupported calculation mode/version/profile pair' using errcode = '22023';
  end if;
  if (p_match->>'canonical_key') is distinct from (v_source || ':' || trim(p_source_fixture_id))
     or (p_match->>'source_fixture_id') is distinct from trim(p_source_fixture_id) then
    raise exception 'Provider fixture IDs do not match the canonical match key' using errcode = '22023';
  end if;

  insert into public.matches (
    canonical_key, match_date, kickoff_at, competition_code, competition_name,
    country, home_team, away_team, schedule_source, schedule_verified_at
  ) values (
    p_match->>'canonical_key',
    (p_match->>'match_date')::date,
    v_kickoff,
    nullif(p_match->>'competition_code',''),
    p_match->>'competition_name',
    nullif(p_match->>'country',''),
    p_match->>'home_team',
    p_match->>'away_team',
    v_source,
    clock_timestamp()
  )
  on conflict (canonical_key) do update set
    match_date = excluded.match_date,
    kickoff_at = excluded.kickoff_at,
    competition_code = excluded.competition_code,
    competition_name = excluded.competition_name,
    country = excluded.country,
    home_team = excluded.home_team,
    away_team = excluded.away_team,
    schedule_source = excluded.schedule_source,
    schedule_verified_at = excluded.schedule_verified_at
  returning id into v_match_id;

  select ms.match_id into v_existing_match_id
  from public.match_sources ms
  where ms.source = v_source and ms.source_fixture_id = trim(p_source_fixture_id)
  for update;
  if found then
    if v_existing_match_id <> v_match_id then
      raise exception 'Provider fixture ID is already linked to another canonical match' using errcode = '23505';
    end if;
    update public.match_sources
      set last_seen_at = clock_timestamp(), competition_name = p_match->>'competition_name'
      where source = v_source and source_fixture_id = trim(p_source_fixture_id);
  else
    insert into public.match_sources (match_id, source, source_fixture_id, competition_name, first_seen_at, last_seen_at)
    values (v_match_id, v_source, trim(p_source_fixture_id), p_match->>'competition_name', clock_timestamp(), clock_timestamp());
  end if;

  if exists (
    select 1 from public.forecasts f
    where f.match_id = v_match_id and f.contributor_id = p_contributor_id
      and f.calculation_mode = v_mode and f.tradition = v_tradition
      and f.algorithm_version = v_algorithm_version
      and f.calculation_profile = v_calculation_profile
  ) then
    return jsonb_build_object('status','duplicate','match_id',v_match_id);
  end if;

  insert into public.forecasts (
    match_id, contributor_id, calculation_mode, tradition, algorithm_version, calculation_profile, start_code,
    source_figures, shield_figures, predicted_outcome, predicted_home_score, predicted_away_score,
    predicted_ht_home, predicted_ht_away, probability_home, probability_draw, probability_away,
    predicted_first_goal_team, expected_goals_home, expected_goals_away,
    probability_over_25, probability_btts, expected_corners_home, expected_corners_away,
    probability_corners_over_95, probability_red_card, probability_penalty
  ) values (
    v_match_id, p_contributor_id, v_mode, v_tradition, v_algorithm_version, v_calculation_profile,
    nullif(p_forecast->>'start_code','')::smallint,
    array(select e.value from jsonb_array_elements_text(p_forecast->'source_figures') with ordinality as e(value,ord) order by e.ord),
    array(select e.value from jsonb_array_elements_text(p_forecast->'shield_figures') with ordinality as e(value,ord) order by e.ord),
    p_forecast->>'predicted_outcome',
    (p_forecast->>'predicted_home_score')::smallint,
    (p_forecast->>'predicted_away_score')::smallint,
    nullif(p_forecast->>'predicted_ht_home','')::smallint,
    nullif(p_forecast->>'predicted_ht_away','')::smallint,
    (p_forecast->>'probability_home')::numeric,
    (p_forecast->>'probability_draw')::numeric,
    (p_forecast->>'probability_away')::numeric,
    nullif(p_forecast->>'predicted_first_goal_team',''),
    nullif(p_forecast->>'expected_goals_home','')::numeric,
    nullif(p_forecast->>'expected_goals_away','')::numeric,
    nullif(p_forecast->>'probability_over_25','')::numeric,
    nullif(p_forecast->>'probability_btts','')::numeric,
    nullif(p_forecast->>'expected_corners_home','')::numeric,
    nullif(p_forecast->>'expected_corners_away','')::numeric,
    nullif(p_forecast->>'probability_corners_over_95','')::numeric,
    nullif(p_forecast->>'probability_red_card','')::numeric,
    nullif(p_forecast->>'probability_penalty','')::numeric
  ) returning id into v_forecast_id;

  return jsonb_build_object('status','created','match_id',v_match_id,'forecast_id',v_forecast_id);
end;
$$;

revoke all on function public.submit_shared_forecast(uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.submit_shared_forecast(uuid, jsonb, jsonb, text) to service_role;

-- Only the server may call this after independently fetching and verifying a
-- final score from the provider. Player names and raw timelines are not stored.
create or replace function public.record_verified_result(
  p_source text,
  p_source_record_id text,
  p_home_score smallint,
  p_away_score smallint,
  p_halftime_home smallint default null,
  p_halftime_away smallint default null,
  p_corners_home smallint default null,
  p_corners_away smallint default null,
  p_first_goal_team text default null,
  p_red_card_occurred boolean default null,
  p_penalty_occurred boolean default null,
  p_events_complete boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_match_id uuid;
  v_result_id uuid;
begin
  if p_source is null or p_source not in ('api-football','football-data','thesportsdb')
     or p_source_record_id is null then
    raise exception 'Verified provider source and record ID required' using errcode = '22023';
  end if;
  select ms.match_id into v_match_id
  from public.match_sources ms
  where ms.source = p_source and ms.source_fixture_id = trim(p_source_record_id);
  if v_match_id is null then
    raise exception 'No canonical match is linked to the verified provider ID' using errcode = 'P0002';
  end if;
  select ro.id into v_result_id
  from public.result_observations ro
  where ro.match_id = v_match_id and ro.source = p_source and ro.source_record_id = trim(p_source_record_id)
  limit 1;
  if v_result_id is not null then
    return jsonb_build_object('status','duplicate','match_id',v_match_id,'result_id',v_result_id);
  end if;
  insert into public.result_observations (
    match_id, contributor_id, source, source_record_id, verification_status,
    home_score, away_score, halftime_home, halftime_away, corners_home, corners_away,
    first_goal_team, red_card_occurred, penalty_occurred, events_complete, verified_at
  ) values (
    v_match_id, null, p_source, trim(p_source_record_id), 'provider_verified',
    p_home_score, p_away_score, p_halftime_home, p_halftime_away, p_corners_home, p_corners_away,
    p_first_goal_team, p_red_card_occurred, p_penalty_occurred, coalesce(p_events_complete,false), clock_timestamp()
  ) returning id into v_result_id;
  return jsonb_build_object('status','created','match_id',v_match_id,'result_id',v_result_id);
end;
$$;

revoke all on function public.record_verified_result(text, text, smallint, smallint, smallint, smallint, smallint, smallint, text, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.record_verified_result(text, text, smallint, smallint, smallint, smallint, smallint, smallint, text, boolean, boolean, boolean) to service_role;

-- No direct browser writes or table reads. The prototype Edge Function
-- validates opt-in, Auth identity, API-Football fixture metadata and result
-- provenance using a server-only service_role key. RLS remains defense in depth.
alter table public.matches enable row level security;
alter table public.match_sources enable row level security;
alter table public.contribution_consents enable row level security;
alter table public.forecasts enable row level security;
alter table public.result_observations enable row level security;
revoke all on public.matches, public.match_sources, public.contribution_consents, public.forecasts, public.result_observations from public, anon, authenticated;
grant all on public.matches, public.match_sources, public.contribution_consents, public.forecasts, public.result_observations to service_role;

-- Sanitized training export. It contains no contributor IDs, API keys, player
-- names, IP addresses, or raw event timelines. Only verified outcomes qualify.
create or replace function public.get_training_samples(
  p_calculation_mode text default null,
  p_algorithm_version text default null,
  p_after date default null,
  p_limit integer default 1000
)
returns table (
  match_date date,
  kickoff_at timestamptz,
  actual_kickoff_at timestamptz,
  schedule_source text,
  schedule_verified_at timestamptz,
  competition_name text,
  country text,
  home_team text,
  away_team text,
  calculation_mode text,
  tradition text,
  algorithm_version text,
  calculation_profile text,
  predicted_at timestamptz,
  kickoff_at_snapshot timestamptz,
  start_code smallint,
  source_figures text[],
  shield_figures text[],
  predicted_outcome text,
  predicted_home_score smallint,
  predicted_away_score smallint,
  predicted_ht_home smallint,
  predicted_ht_away smallint,
  probability_home numeric,
  probability_draw numeric,
  probability_away numeric,
  predicted_first_goal_team text,
  expected_goals_home numeric,
  expected_goals_away numeric,
  probability_over_25 numeric,
  probability_btts numeric,
  expected_corners_home numeric,
  expected_corners_away numeric,
  probability_corners_over_95 numeric,
  probability_red_card numeric,
  probability_penalty numeric,
  actual_home_score smallint,
  actual_away_score smallint,
  actual_halftime_home smallint,
  actual_halftime_away smallint,
  actual_corners_home smallint,
  actual_corners_away smallint,
  actual_first_goal_team text,
  actual_red_card boolean,
  actual_penalty boolean,
  events_complete boolean,
  result_source text,
  result_verification text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    m.match_date, m.kickoff_at, m.actual_kickoff_at, m.schedule_source, m.schedule_verified_at,
    m.competition_name, m.country, m.home_team, m.away_team,
    f.calculation_mode, f.tradition, f.algorithm_version, f.calculation_profile, f.predicted_at, f.kickoff_at_snapshot, f.start_code,
    f.source_figures, f.shield_figures, f.predicted_outcome,
    f.predicted_home_score, f.predicted_away_score, f.predicted_ht_home, f.predicted_ht_away,
    f.probability_home, f.probability_draw, f.probability_away, f.predicted_first_goal_team,
    f.expected_goals_home, f.expected_goals_away, f.probability_over_25, f.probability_btts,
    f.expected_corners_home, f.expected_corners_away, f.probability_corners_over_95,
    f.probability_red_card, f.probability_penalty,
    r.home_score, r.away_score, r.halftime_home, r.halftime_away,
    r.corners_home, r.corners_away, r.first_goal_team, r.red_card_occurred,
    r.penalty_occurred, r.events_complete, r.source, r.verification_status
  from public.forecasts f
  join public.matches m on m.id = f.match_id
  join lateral (
    select ro.*
    from public.result_observations ro
    where ro.match_id = f.match_id
      and ro.verification_status in ('community_verified','provider_verified')
    order by
      case ro.verification_status when 'provider_verified' then 0 else 1 end,
      ro.verified_at desc,
      ro.created_at desc
    limit 1
  ) r on true
  where (p_calculation_mode is null or f.calculation_mode = p_calculation_mode)
    and (p_algorithm_version is null or f.algorithm_version = p_algorithm_version)
    and (p_after is null or m.match_date >= p_after)
    and m.schedule_verified_at is not null
    and m.actual_kickoff_at is not null
    and f.predicted_at < m.actual_kickoff_at
  order by m.match_date desc, f.predicted_at desc
  limit least(greatest(coalesce(p_limit, 1000), 1), 5000);
$$;

revoke all on function public.get_training_samples(text, text, date, integer) from public, anon, authenticated;
grant execute on function public.get_training_samples(text, text, date, integer) to service_role;

-- A contributor can later remove only their own anonymous submissions through
-- an explicit consent/UI flow. This never deletes the shared fixture itself.
create or replace function public.delete_my_shared_contributions()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer := 0;
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Anonymous or authenticated session required';
  end if;
  delete from public.forecasts where contributor_id = v_uid;
  get diagnostics v_count = row_count;
  v_deleted := v_deleted + v_count;
  delete from public.result_observations where contributor_id = v_uid;
  get diagnostics v_count = row_count;
  v_deleted := v_deleted + v_count;
  delete from public.contribution_consents where contributor_id = v_uid;
  return v_deleted;
end;
$$;

revoke all on function public.delete_my_shared_contributions() from public;
grant execute on function public.delete_my_shared_contributions() to authenticated;

commit;
