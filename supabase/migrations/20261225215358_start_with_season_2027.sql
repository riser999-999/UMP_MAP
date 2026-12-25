-- Die App beginnt mit der Saison 2027. Aeltere Saisons werden weder geladen noch behalten.
create function private.seasons_to_sync(p_today date) returns setof integer
language sql immutable set search_path = '' as $$
  select generate_series(greatest(extract(year from p_today)::integer, 2027), extract(year from p_today)::integer + 1)
$$;
revoke execute on function private.seasons_to_sync(date) from public, anon, authenticated;

create or replace function private.sync_all() returns void
language plpgsql set search_path = '' as $$
declare s integer;
begin
  for s in select private.seasons_to_sync((now() at time zone 'Europe/Berlin')::date) loop
    perform private.sync_season(s);
  end loop;
  delete from private.sync_runs where started_at < now() - interval '60 days';
end $$;

-- Plaetze bleiben samt Koordinaten erhalten, spaetere Saisons nutzen sie wieder.
delete from public.matches where season < 2027;
delete from public.sync_status where season < 2027;
delete from public.leagues l where not exists (select 1 from public.matches m where m.league_id = l.id);
