-- =============================================================================
-- Cutline: barber levels (1–5)
--
-- Points come only from activity inside Cutline, so keeping bookings in the app pays off.
-- Rules mirrored from mobile/src/lib/levels.ts (keep in sync):
--   completed visit +10, returning customer (2+ completed visits) +20,
--   5-star review +5, 4-star +2, 1–2 stars -10,
--   barber cancels a confirmed booking -15, upheld report against the barber -50; never below 0.
--   Level thresholds 0 / 100 / 300 / 700 / 1500 points.
--   Level 4 also needs >= 5 reviews averaging >= 4.3; level 5 >= 15 reviews averaging >= 4.6.
-- The level is stored on barbers (not writable by clients: column grants in migration 002),
-- kept current by triggers, shown publicly and weighted into search ranking.
-- =============================================================================

alter table public.barbers
  add column level smallint not null default 1 check (level between 1 and 5),
  add column level_points integer not null default 0 check (level_points >= 0);

/** Raw counts behind a barber's points (visible hidden reviews excluded). */
create function public.barber_level_stats(p_barber_id uuid)
returns table (
  completed integer,
  repeat_customers integer,
  five_star integer,
  four_star integer,
  low_star integer,
  barber_cancellations integer,
  upheld_reports integer,
  rating_average numeric,
  rating_count integer
)
language sql stable security definer set search_path = ''
as $$
  select
    (select count(*)::int from public.bookings where barber_id = p_barber_id and status = 'completed'),
    (select count(*)::int from (
       select customer_id from public.bookings
        where barber_id = p_barber_id and status = 'completed' and customer_id is not null
        group by customer_id having count(*) >= 2) r),
    (select count(*)::int from public.reviews where barber_id = p_barber_id and not is_hidden and rating = 5),
    (select count(*)::int from public.reviews where barber_id = p_barber_id and not is_hidden and rating = 4),
    (select count(*)::int from public.reviews where barber_id = p_barber_id and not is_hidden and rating <= 2),
    (select count(*)::int from public.bookings where barber_id = p_barber_id and status = 'cancelled_by_barber'),
    (select count(*)::int from public.reports rp
      where rp.status = 'resolved'
        and ((rp.target_type = 'barber' and rp.target_id = p_barber_id)
          or (rp.target_type = 'profile' and rp.target_id = (select profile_id from public.barbers where id = p_barber_id)))),
    (select coalesce(round(avg(rating)::numeric, 2), 0) from public.reviews where barber_id = p_barber_id and not is_hidden),
    (select count(*)::int from public.reviews where barber_id = p_barber_id and not is_hidden);
$$;

create function public._level_points(
  p_completed integer, p_repeat integer, p_five integer, p_four integer,
  p_low integer, p_cancellations integer, p_reports integer) returns integer
language sql immutable set search_path = ''
as $$
  select greatest(0, p_completed * 10 + p_repeat * 20 + p_five * 5 + p_four * 2
                     - p_low * 10 - p_cancellations * 15 - p_reports * 50);
$$;

create function public._level_for(p_points integer, p_rating numeric, p_reviews integer) returns smallint
language sql immutable set search_path = ''
as $$
  select case
    when p_points >= 1500 and p_reviews >= 15 and p_rating >= 4.6 then 5
    when p_points >= 700 and p_reviews >= 5 and p_rating >= 4.3 then 4
    when p_points >= 300 then 3
    when p_points >= 100 then 2
    else 1 end::smallint;
$$;

create function public.refresh_barber_level(p_barber_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  s record;
  pts integer;
  lvl smallint;
begin
  if p_barber_id is null then return; end if;
  select * into s from public.barber_level_stats(p_barber_id);
  pts := public._level_points(s.completed, s.repeat_customers, s.five_star, s.four_star, s.low_star, s.barber_cancellations, s.upheld_reports);
  lvl := public._level_for(pts, s.rating_average, s.rating_count);
  update public.barbers set level_points = pts, level = lvl
   where id = p_barber_id and (level_points, level) is distinct from (pts, lvl);
end;
$$;

create function public._on_level_source_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'reports' then
    if new.target_type = 'barber' then
      perform public.refresh_barber_level(new.target_id);
    elsif new.target_type = 'profile' then
      perform public.refresh_barber_level((select id from public.barbers where profile_id = new.target_id));
    end if;
  else
    perform public.refresh_barber_level(coalesce(new.barber_id, old.barber_id));
  end if;
  return null;
end;
$$;

create trigger bookings_refresh_level after update of status on public.bookings
  for each row when (old.status is distinct from new.status)
  execute function public._on_level_source_change();
create trigger reviews_refresh_level after insert or update of rating, is_hidden or delete on public.reviews
  for each row execute function public._on_level_source_change();
create trigger reports_refresh_level after update of status on public.reports
  for each row when (old.status is distinct from new.status)
  execute function public._on_level_source_change();

/** The signed-in barber's level, points and the counts behind them. */
create function public.my_barber_level()
returns table (
  level smallint,
  points integer,
  completed integer,
  repeat_customers integer,
  five_star integer,
  four_star integer,
  low_star integer,
  barber_cancellations integer,
  upheld_reports integer,
  rating_average numeric,
  rating_count integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  bid uuid;
  s record;
  pts integer;
begin
  select id into bid from public.barbers where profile_id = auth.uid();
  if bid is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into s from public.barber_level_stats(bid);
  pts := public._level_points(s.completed, s.repeat_customers, s.five_star, s.four_star, s.low_star, s.barber_cancellations, s.upheld_reports);
  return query select public._level_for(pts, s.rating_average, s.rating_count), pts,
    s.completed, s.repeat_customers, s.five_star, s.four_star, s.low_star,
    s.barber_cancellations, s.upheld_reports, s.rating_average, s.rating_count;
end;
$$;

revoke execute on function public.barber_level_stats(uuid), public._level_points(integer, integer, integer, integer, integer, integer, integer),
  public._level_for(integer, numeric, integer), public.refresh_barber_level(uuid),
  public._on_level_source_change(), public.my_barber_level() from public;
grant execute on function public.my_barber_level() to authenticated;

-- Existing barbers start at their earned level.
select public.refresh_barber_level(id) from public.barbers;

-- Search: the level now counts towards "recommended" (10 %).
create or replace function public.search_barbers(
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
    select b.id, b.timezone, b.created_at, b.level,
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
