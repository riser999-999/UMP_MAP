create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

create schema if not exists private;
revoke all on schema private from public;

create table public.leagues (
  id integer primary key,
  name text not null,
  acronym text,
  sport text not null check (sport in ('baseball','softball')),
  human_sport text,
  category text not null check (category in ('top','nachwuchs','weitere')),
  sort integer
);

create table public.fields (
  id integer primary key,
  name text,
  street text,
  postal_code text,
  city text,
  lat double precision,
  lng double precision,
  geo_source text check (geo_source in ('nominatim','nominatim_city','manual')),
  geocoded_address text,
  geocoded_at timestamptz
);

create table public.matches (
  id integer primary key,
  match_no text,
  season smallint not null,
  starts_at timestamptz not null,
  match_day date not null,
  state text not null,
  human_state text,
  home_team text,
  away_team text,
  home_runs integer,
  away_runs integer,
  league_id integer not null references public.leagues(id),
  field_id integer references public.fields(id),
  umpires_from text,
  umpires jsonb not null default '[]'::jsonb
);
create index matches_match_day_idx on public.matches (match_day);
create index matches_league_id_idx on public.matches (league_id);
create index matches_field_id_idx on public.matches (field_id);
create index matches_season_idx on public.matches (season);

create table public.sync_status (
  season smallint primary key,
  last_success_at timestamptz not null,
  match_count integer not null
);

create table private.sync_runs (
  id bigint generated always as identity primary key,
  season smallint not null,
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  ok boolean,
  match_count integer,
  error text
);

alter table public.leagues enable row level security;
alter table public.fields enable row level security;
alter table public.matches enable row level security;
alter table public.sync_status enable row level security;
alter table private.sync_runs enable row level security;

create policy "public read" on public.leagues for select to anon, authenticated using (true);
create policy "public read" on public.fields for select to anon, authenticated using (true);
create policy "public read" on public.matches for select to anon, authenticated using (true);
create policy "public read" on public.sync_status for select to anon, authenticated using (true);

revoke all on public.leagues, public.fields, public.matches, public.sync_status from anon, authenticated;
grant select on public.leagues, public.fields, public.matches, public.sync_status to anon, authenticated;

create function private.league_category(p_acronym text, p_name text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_acronym ~ '^(1BLH|2BLH|BLD)' then 'top'
    when p_name ~* '(sch(ü|ue)ler|jugend|junior|junor|kinder|\yt(ee)?-?ball|toss ?ball|coach|\yU ?\d{1,2})' then 'nachwuchs'
    else 'weitere' end
$$;

create function private.sync_season(p_season integer) returns text
language plpgsql set search_path = '' as $$
declare
  v_run bigint;
  v_status integer;
  v_body text;
  v_data jsonb;
  v_new integer;
  v_old integer;
  v_err text;
begin
  insert into private.sync_runs (season) values (p_season) returning id into v_run;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '90');
    perform extensions.http_set_curlopt('CURLOPT_USERAGENT', 'Ump_Map/1.0 (+https://github.com/riser999-999/UMP_MAP)');
    for i in 1..3 loop
      begin
        select r.status, r.content into v_status, v_body
        from extensions.http_get('https://bsm.baseball-softball.de/matches.json?compact=true&filters%5Bseasons%5D%5B%5D='
          || p_season || '&filters%5Bgamedays%5D%5B%5D=any') r;
        exit when v_status = 200;
        v_err := 'HTTP ' || v_status;
      exception when others then
        v_status := null; v_err := sqlerrm;
      end;
      if i < 3 then perform pg_catalog.pg_sleep(5 * i); end if;
    end loop;
    if v_status is distinct from 200 then
      raise exception 'BSM nicht erreichbar: %', v_err;
    end if;

    v_data := v_body::jsonb;
    if jsonb_typeof(v_data) <> 'array' then raise exception 'BSM-Antwort ist keine Liste'; end if;
    v_new := jsonb_array_length(v_data);
    select count(*) into v_old from public.matches where season = p_season;
    if v_old > 0 and v_new < v_old * 0.7 then
      raise exception 'Schutz: BSM lieferte % statt bisher % Spiele, nichts geaendert', v_new, v_old;
    end if;

    insert into public.leagues as t (id, name, acronym, sport, human_sport, category, sort)
    select distinct on ((l->>'id')::integer)
      (l->>'id')::integer, l->>'name', l->>'acronym', split_part(l->>'sport', '_', 1), l->>'human_sport',
      private.league_category(l->>'acronym', l->>'name'), (l->>'sort')::integer
    from (select m->'league' as l from jsonb_array_elements(v_data) m) x
    on conflict (id) do update set name = excluded.name, acronym = excluded.acronym, sport = excluded.sport,
      human_sport = excluded.human_sport, category = excluded.category, sort = excluded.sort
    where (t.name, t.acronym, t.sport, t.human_sport, t.category, t.sort)
      is distinct from (excluded.name, excluded.acronym, excluded.sport, excluded.human_sport, excluded.category, excluded.sort);

    insert into public.fields as t (id, name, street, postal_code, city)
    select distinct on ((f->>'id')::integer)
      (f->>'id')::integer, f->>'name', f->>'street', f->>'postal_code', f->>'city'
    from (select m->'field' as f from jsonb_array_elements(v_data) m) x
    where jsonb_typeof(f) = 'object'
    on conflict (id) do update set name = excluded.name, street = excluded.street,
      postal_code = excluded.postal_code, city = excluded.city
    where (t.name, t.street, t.postal_code, t.city)
      is distinct from (excluded.name, excluded.street, excluded.postal_code, excluded.city);

    insert into public.matches as t (id, match_no, season, starts_at, match_day, state, human_state, home_team, away_team,
      home_runs, away_runs, league_id, field_id, umpires_from, umpires)
    select distinct on ((m->>'id')::integer)
      (m->>'id')::integer, m->>'match_id', p_season, (m->>'time')::timestamptz,
      ((m->>'time')::timestamptz at time zone 'Europe/Berlin')::date,
      m->>'state', m->>'human_state', m->>'home_team_name', m->>'away_team_name',
      (m->>'home_runs')::integer, (m->>'away_runs')::integer,
      (m->'league'->>'id')::integer, (m->'field'->>'id')::integer,
      coalesce(m->'umpire_selection'->>'short_name', m->'umpire_selection'->>'name'),
      coalesce((select jsonb_agg(jsonb_build_object(
          'name', concat_ws(' ', nullif(trim(a->'license'->'person'->>'first_name'), ''),
                    nullif(left(trim(a->'license'->'person'->>'last_name'), 1), '') || '.'),
          'level', a->'license'->>'level') order by o)
        from jsonb_array_elements(case when jsonb_typeof(m->'umpire_assignments') = 'array'
          then m->'umpire_assignments' else '[]'::jsonb end) with ordinality u(a, o)
        where jsonb_typeof(a->'license') = 'object'), '[]'::jsonb)
    from jsonb_array_elements(v_data) m
    on conflict (id) do update set match_no = excluded.match_no, season = excluded.season, starts_at = excluded.starts_at,
      match_day = excluded.match_day, state = excluded.state, human_state = excluded.human_state,
      home_team = excluded.home_team, away_team = excluded.away_team, home_runs = excluded.home_runs,
      away_runs = excluded.away_runs, league_id = excluded.league_id, field_id = excluded.field_id,
      umpires_from = excluded.umpires_from, umpires = excluded.umpires
    where (t.match_no, t.season, t.starts_at, t.state, t.human_state, t.home_team, t.away_team, t.home_runs, t.away_runs,
           t.league_id, t.field_id, t.umpires_from, t.umpires)
      is distinct from (excluded.match_no, excluded.season, excluded.starts_at, excluded.state, excluded.human_state,
           excluded.home_team, excluded.away_team, excluded.home_runs, excluded.away_runs,
           excluded.league_id, excluded.field_id, excluded.umpires_from, excluded.umpires);

    delete from public.matches d where d.season = p_season
      and not exists (select 1 from jsonb_array_elements(v_data) m where (m->>'id')::integer = d.id);

    if v_new > 0 then
      insert into public.sync_status (season, last_success_at, match_count) values (p_season, clock_timestamp(), v_new)
      on conflict (season) do update set last_success_at = excluded.last_success_at, match_count = excluded.match_count;
    end if;
    update private.sync_runs set finished_at = clock_timestamp(), ok = true, match_count = v_new where id = v_run;
    return 'ok: ' || v_new;
  exception when others then
    update private.sync_runs set finished_at = clock_timestamp(), ok = false, match_count = v_new, error = left(sqlerrm, 500) where id = v_run;
    return 'fehler: ' || left(sqlerrm, 500);
  end;
end $$;

create function private.sync_all() returns void
language plpgsql set search_path = '' as $$
declare y integer := extract(year from now() at time zone 'Europe/Berlin')::integer;
begin
  perform private.sync_season(y);
  perform private.sync_season(y + 1);
  delete from private.sync_runs where started_at < now() - interval '60 days';
end $$;

create function private.geocode_pending(p_limit integer default 20) returns integer
language plpgsql set search_path = '' as $$
declare
  f record; v_addr text; v_city text; v_q text; v_src text; r record; v_hit jsonb; n integer := 0;
begin
  if not pg_try_advisory_xact_lock(7391001) then return 0; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '15');
  perform extensions.http_set_curlopt('CURLOPT_USERAGENT', 'Ump_Map/1.0 (+https://github.com/riser999-999/UMP_MAP)');
  for f in
    select x.*, concat_ws(', ', nullif(trim(x.street), ''), nullif(concat_ws(' ', x.postal_code, x.city), '')) as addr
    from public.fields x
    where x.geo_source is distinct from 'manual' and nullif(trim(x.city), '') is not null
      and (x.geocoded_at is null
        or x.geocoded_address is distinct from concat_ws(', ', nullif(trim(x.street), ''), nullif(concat_ws(' ', x.postal_code, x.city), ''))
        or (x.lat is null and x.geocoded_at < now() - interval '7 days'))
    order by x.id limit p_limit
  loop
    v_addr := f.addr; v_city := concat_ws(' ', f.postal_code, f.city); v_hit := null; v_src := null;
    foreach v_q in array array[v_addr, v_city] loop
      perform pg_catalog.pg_sleep(1.1);
      select h.status, h.content into r from extensions.http_get(
        'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=de,at,nl,ch&q=' || extensions.urlencode(v_q)) h;
      if r.status <> 200 then raise exception 'Nominatim HTTP %', r.status; end if;
      v_hit := (r.content::jsonb)->0;
      if v_hit is not null then
        v_src := case when v_q = v_addr and v_addr <> v_city then 'nominatim' else 'nominatim_city' end;
        exit;
      end if;
    end loop;
    update public.fields set lat = (v_hit->>'lat')::double precision, lng = (v_hit->>'lon')::double precision,
      geo_source = v_src, geocoded_address = v_addr, geocoded_at = clock_timestamp() where id = f.id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;

create function public.get_match_days() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', d.match_day, 'sport', d.sport, 'category', d.category, 'count', d.n)
    order by d.match_day, d.sport, d.category), '[]'::jsonb)
  from (select m.match_day, l.sport, l.category, count(*) as n
        from public.matches m join public.leagues l on l.id = m.league_id group by 1, 2, 3) d
$$;

create function public.get_matches(p_day date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'matchNo', m.match_no, 'season', m.season, 'startsAt', m.starts_at,
      'state', m.state, 'humanState', m.human_state, 'homeTeam', m.home_team, 'awayTeam', m.away_team,
      'homeRuns', m.home_runs, 'awayRuns', m.away_runs, 'umpiresFrom', m.umpires_from, 'umpires', m.umpires,
      'league', jsonb_build_object('id', l.id, 'name', l.name, 'acronym', l.acronym, 'sport', l.sport,
        'humanSport', l.human_sport, 'category', l.category),
      'field', case when f.id is null then null else jsonb_build_object('id', f.id, 'name', f.name, 'street', f.street,
        'postalCode', f.postal_code, 'city', f.city, 'lat', f.lat, 'lng', f.lng, 'geoSource', f.geo_source) end
    ) order by m.starts_at, l.sort, m.id), '[]'::jsonb)
  from public.matches m join public.leagues l on l.id = m.league_id left join public.fields f on f.id = m.field_id
  where m.match_day = p_day
$$;

revoke execute on function public.get_match_days(), public.get_matches(date) from public;
grant execute on function public.get_match_days(), public.get_matches(date) to anon, authenticated;
