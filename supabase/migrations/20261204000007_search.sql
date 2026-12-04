-- =============================================================================
-- Cutline: location-aware search (Phase 7)
--  * PostGIS geography column + GiST index: distance filters use the index
--  * Accent- and case-insensitive text search ("sodermalm" finds "Södermalm"),
--    every word must match; small typos tolerated via trigram similarity
--  * Pagination (offset/limit) with a total count
-- On Supabase these extensions are available; they live in the "extensions" schema.
-- =============================================================================

-- Migration 002 revoked the default EXECUTE-to-PUBLIC for new functions (globally).
-- Extension functions (PostGIS, unaccent, trigram) need the normal default, so
-- restore it while the extensions are created, then revoke it again.
alter default privileges grant execute on functions to public;
create extension if not exists postgis with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;
alter default privileges revoke execute on functions from public;

alter table public.barbers
  add column geo extensions.geography(Point, 4326)
  generated always as (
    case when latitude is null or longitude is null then null
         else extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography end
  ) stored;

drop index if exists public.barbers_location_idx;
create index barbers_geo_idx on public.barbers using gist (geo) where status = 'active';

-- Lower-case, accent-free text for matching. Immutable wrapper (unaccent itself is only stable).
create function public.search_normalize(t text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')));
$$;

/** True if every word of the query occurs in the text (or, for words of 4+ letters, nearly does: one extra or missing letter, but not a different word such as Östermalm for Södermalm). */
create function public.search_matches(p_text text, p_query text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select coalesce(bool_and(
           position(term in public.search_normalize(p_text)) > 0
           or (char_length(term) >= 4 and extensions.word_similarity(term, public.search_normalize(p_text)) >= 0.75)
         ), true)
    from unnest(regexp_split_to_array(btrim(public.search_normalize(p_query)), '\s+')) as term
   where term <> '';
$$;

drop function public.search_barbers(double precision, double precision, text, integer, numeric, double precision, boolean, text, integer);

/**
 * Active barbers near (p_lat, p_lng) with computed fields, in the requested order.
 * Ranking ("recommended") = fair rating 45% + proximity 30% + availability 20% + new-barber boost.
 * total_count is the number of matches before pagination.
 */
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
  p_offset integer default 0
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
  here := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;

  return query
  with base as (
    select b.id, b.timezone, b.created_at,
           extensions.st_distance(b.geo, here) / 1000 as dist,
           (select min(s.price_minor) from public.barber_services s where s.barber_id = b.id and s.is_active) as from_price,
           public.fair_rating(b.rating_average, b.rating_count) as fair
      from public.barbers b
     where b.status = 'active'
       and b.geo is not null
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
           (f.fair / 5) * 0.45
           + (1 / (1 + f.dist / 3)) * 0.30
           + (1 / (1 + coalesce(greatest(extract(epoch from f.next_free - now()) / 3600, 0), 24 * 14) / 24)) * 0.20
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

revoke execute on function public.search_normalize(text), public.search_matches(text, text),
  public.search_barbers(double precision, double precision, text, integer, numeric, double precision, boolean, text, integer, integer)
  from public;
grant execute on function public.search_barbers(double precision, double precision, text, integer, numeric, double precision, boolean, text, integer, integer)
  to anon, authenticated;
