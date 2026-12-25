create or replace function private.geocode_pending(p_limit integer default 20) returns integer
language plpgsql set search_path = '' as $$
declare
  f record; v_addr text; v_city text; v_q text; v_src text; v_status integer; v_body text; v_hit jsonb; n integer := 0;
begin
  if not pg_try_advisory_xact_lock(7391001) then return 0; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '15');
  perform extensions.http_set_curlopt('CURLOPT_USERAGENT', 'Ump_Map/1.0 (+https://github.com/riser999-999/UMP_MAP)');
  for f in
    select x.*, concat_ws(', ', nullif(trim(x.street), ''), nullif(concat_ws(' ', x.postal_code, x.city), '')) as addr
    from public.fields x
    where x.geo_source is distinct from 'manual' and nullif(trim(x.city), '') is not null
      and trim(x.city) !~* '^(n/?a|-+|unbekannt)$' -- Platzhalter in BSM, ergaeben Zufallstreffer
      and (x.geocoded_at is null
        or x.geocoded_address is distinct from concat_ws(', ', nullif(trim(x.street), ''), nullif(concat_ws(' ', x.postal_code, x.city), ''))
        or (x.lat is null and x.geocoded_at < now() - interval '7 days'))
    order by x.id limit p_limit
  loop
    v_addr := f.addr; v_city := concat_ws(' ', f.postal_code, f.city); v_hit := null; v_src := null;
    foreach v_q in array array[v_addr, v_city] loop
      perform pg_catalog.pg_sleep(1.1);
      begin
        select h.status, h.content into v_status, v_body from extensions.http_get(
          'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=de,at,nl,ch&q=' || extensions.urlencode(v_q)) h;
      exception when others then
        v_status := null;
      end;
      -- Bei Stoerung abbrechen, bisherige Treffer behalten, naechster Lauf macht weiter
      if v_status is distinct from 200 then return n; end if;
      v_hit := (v_body::jsonb)->0;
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

-- Zufallstreffer fuer Platzhalter-Adressen entfernen, Handkorrekturen bleiben
update public.fields set lat = null, lng = null, geo_source = null, geocoded_address = null, geocoded_at = null
where geo_source is distinct from 'manual' and trim(city) ~* '^(n/?a|-+|unbekannt)$';
