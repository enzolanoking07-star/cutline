-- =============================================================================
-- Who a barber cuts: men, women and/or kids. Shown on the profile and used as a
-- search filter. Existing barbers keep 'men' (Cutline started as a barber app).
-- =============================================================================

alter table public.barbers add column if not exists clientele text[] not null default '{men}';
alter table public.barbers drop constraint if exists barbers_clientele_check;
alter table public.barbers add constraint barbers_clientele_check
  check (cardinality(clientele) between 1 and 3 and clientele <@ array['men', 'women', 'kids']);
grant update (clientele) on public.barbers to authenticated;

drop function if exists public.search_barbers(double precision, double precision, text, integer, numeric, double precision, boolean, text, integer, integer);
drop function if exists public.search_barbers(double precision, double precision, text, integer, numeric, double precision, boolean, text, integer, integer, text);

create function public.search_barbers(
  p_lat double precision,
  p_lng double precision,
  p_query text default null,
  p_max_price_minor integer default null,
  p_min_rating numeric default null,
  p_max_distance_km double precision default null,
  p_available_today boolean default false,
  p_sort text default 'recommended',
  p_limit integer default 50,
  p_offset integer default 0,
  p_clientele text default null
)
returns table (
  barber_id uuid,
  distance_km double precision,
  from_price_minor integer,
  fair_rating numeric,
  next_available timestamptz,
  is_new boolean,
  score double precision,
  total_count bigint
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  here extensions.geography;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid_input';
  end if;
  if char_length(coalesce(p_query, '')) > 100 then
    raise exception 'invalid_input';
  end if;
  if p_clientele is not null and p_clientele not in ('men', 'women', 'kids') then
    raise exception 'invalid_input';
  end if;
  here := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;

  return query
  with base as (
    select b.id, b.timezone, b.created_at, b.level,
           extensions.st_distance(b.geo, here) / 1000 as dist,
           (select min(s.price_minor) from public.barber_services s where s.barber_id = b.id and s.is_active) as from_price,
           public.fair_rating(b.rating_average, b.rating_count) as fair
      from public.barbers b
     where b.status = 'active'
       and b.geo is not null
       and (p_clientele is null or p_clientele = any (b.clientele))
       and (p_max_distance_km is null or extensions.st_dwithin(b.geo, here, p_max_distance_km * 1000))
       and exists (select 1 from public.barber_services s where s.barber_id = b.id and s.is_active)
       and (
         coalesce(btrim(p_query), '') = ''
         or public.search_matches(
              concat_ws(' ', b.display_name, b.area, b.city, b.address, array_to_string(b.specialties, ' '),
                        (select string_agg(s.name, ' ') from public.barber_services s where s.barber_id = b.id and s.is_active)),
              p_query)
       )
  ),
  filtered as (
    select base.*, public.next_available_slot(base.id) as next_free
      from base
     where (p_max_price_minor is null or from_price <= p_max_price_minor)
       and (p_min_rating is null or fair >= p_min_rating)
  ),
  scored as (
    select f.*,
           (f.fair / 5) * 0.40
           + (1 / (1 + f.dist / 3)) * 0.27
           + (1 / (1 + coalesce(greatest(extract(epoch from f.next_free - now()) / 3600, 0), 24 * 14) / 24)) * 0.18
           + ((f.level - 1) / 4.0) * 0.10
           + case when f.created_at > now() - interval '45 days' then 0.05 else 0 end as relevance
      from filtered f
     where not coalesce(p_available_today, false)
        or (f.next_free is not null and (f.next_free at time zone f.timezone)::date = (now() at time zone f.timezone)::date)
  )
  select s.id, s.dist, s.from_price, round(s.fair, 3), s.next_free,
         s.created_at > now() - interval '45 days', s.relevance::double precision, count(*) over ()
    from scored s
   order by
     case when p_sort = 'distance' then s.dist end asc,
     case when p_sort = 'price_low' then s.from_price end asc,
     case when p_sort = 'rating' then s.fair end desc,
     s.relevance desc,
     s.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 1000);
end;
$$;

revoke all on function public.search_barbers(double precision, double precision, text, integer, numeric, double precision, boolean, text, integer, integer, text) from public;
grant execute on function public.search_barbers(double precision, double precision, text, integer, numeric, double precision, boolean, text, integer, integer, text) to anon, authenticated;
