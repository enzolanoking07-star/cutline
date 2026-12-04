-- =============================================================================
-- Phase 7: PostGIS distance, accent-insensitive multi-word search, pagination
-- =============================================================================
begin;
set local role anon;
do $$
declare
  n int;
  total bigint;
  d double precision;
  ids uuid[];
  page1 uuid[];
  page2 uuid[];
begin
  select count(*), max(total_count) into n, total from public.search_barbers(59.3303, 18.0586);
  if n = 0 or total <> n then raise exception 'unpaged search: n=% total=%', n, total; end if;

  -- accents and case
  if (select count(*) from public.search_barbers(59.3303, 18.0586, p_query => 'sodermalm'))
     <> (select count(*) from public.search_barbers(59.3303, 18.0586, p_query => 'Södermalm')) then
    raise exception 'accent-insensitive search failed';
  end if;
  if (select count(*) from public.search_barbers(59.3303, 18.0586, p_query => 'sodermalm')) = 0 then raise exception 'sodermalm found nothing'; end if;

  -- every word must match
  select count(*) into n from public.search_barbers(59.3303, 18.0586, p_query => 'fade sodermalm');
  if n = 0 or n > (select count(*) from public.search_barbers(59.3303, 18.0586, p_query => 'fade')) then raise exception 'multi-word AND failed (%)', n; end if;
  if exists (select 1 from public.search_barbers(59.3303, 18.0586, p_query => 'fade xyzzyqq')) then raise exception 'non-matching word ignored'; end if;

  -- small typo
  if not exists (select 1 from public.search_barbers(59.3303, 18.0586, p_query => 'sodermalmm')) then raise exception 'typo not tolerated'; end if;
  -- ...but a different area is not a typo
  if exists (select 1 from public.search_barbers(59.3303, 18.0586, p_query => 'ostermalm') where barber_id = 'b0000000-0000-4000-8000-000000000001') then
    raise exception 'Östermalm matched a Södermalm barber';
  end if;
  -- wildcard characters are literal
  if exists (select 1 from public.search_barbers(59.3303, 18.0586, p_query => '%_%')) then raise exception 'wildcards matched'; end if;

  -- distance is real geodesic distance (Stockholm Central -> Adam at Götgatan 48 ≈ 2.2 km)
  select distance_km into d from public.search_barbers(59.3303, 18.0586) where barber_id = 'b0000000-0000-4000-8000-000000000001';
  if d not between 1.8 and 2.6 then raise exception 'distance off: %', d; end if;

  -- distance filter, and it depends on where you are (Solna)
  if exists (select 1 from public.search_barbers(59.3303, 18.0586, p_max_distance_km => 2) where distance_km > 2) then raise exception 'distance filter leaked'; end if;
  select array_agg(barber_id order by distance_km) into ids from public.search_barbers(59.3600, 18.0009, p_sort => 'distance');
  select array_agg(barber_id order by distance_km) into page1 from public.search_barbers(59.3150, 18.0700, p_sort => 'distance');
  if ids[1] = page1[1] then raise exception 'nearest barber should differ between Solna and Södermalm'; end if;

  -- pagination: stable, non-overlapping pages; total unchanged
  select array_agg(barber_id) into ids from public.search_barbers(59.3303, 18.0586, p_sort => 'rating', p_limit => 50);
  select array_agg(barber_id) into page1 from public.search_barbers(59.3303, 18.0586, p_sort => 'rating', p_limit => 3, p_offset => 0);
  select array_agg(barber_id) into page2 from public.search_barbers(59.3303, 18.0586, p_sort => 'rating', p_limit => 3, p_offset => 3);
  if page1 || page2 <> ids[1:6] then raise exception 'pages % + % do not match %', page1, page2, ids; end if;
  if (select max(total_count) from public.search_barbers(59.3303, 18.0586, p_limit => 2)) <> array_length(ids, 1) then raise exception 'total_count wrong'; end if;
  if (select count(*) from public.search_barbers(59.3303, 18.0586, p_limit => 1000)) > 50 then raise exception 'limit not capped'; end if;

  -- bad input
  begin
    perform public.search_barbers(123, 18);
    raise exception 'bad latitude accepted';
  exception when others then if sqlerrm <> 'invalid_input' then raise; end if; end;
  begin
    perform public.search_barbers(59.3, 18.0, p_query => repeat('a', 101));
    raise exception 'long query accepted';
  exception when others then if sqlerrm <> 'invalid_input' then raise; end if; end;
end $$;

-- helpers are not callable from the API
set local role anon;
do $$
begin
  perform public.search_matches('a', 'a');
  raise exception 'anon could call search_matches';
exception when insufficient_privilege then null; end $$;
rollback;

select 'search tests passed';
