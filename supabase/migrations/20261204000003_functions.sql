-- =============================================================================
-- Cutline: server-side business logic
--
-- All state-changing booking/review operations happen here, in SECURITY DEFINER
-- functions with an empty search_path and explicit authorization checks.
-- Errors are raised with a stable machine-readable MESSAGE (e.g. 'slot_unavailable')
-- that the app maps to user-facing text.
--
-- Rules mirrored from mobile/src/lib (keep in sync):
--   SLOT_STEP_MINUTES = 15, MIN_LEAD_TIME = 60 min, MAX_ADVANCE = 90 days,
--   FREE_CANCELLATION = 24 h, ranking prior = 8 reviews at 4.5.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Rating aggregates (never written by clients)
-- ---------------------------------------------------------------------------
create function public.refresh_barber_rating() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare target uuid := coalesce(new.barber_id, old.barber_id);
begin
  update public.barbers b
     set rating_average = coalesce(s.avg, 0), rating_count = coalesce(s.cnt, 0)
    from (select round(avg(rating)::numeric, 2) as avg, count(*)::int as cnt
            from public.reviews where barber_id = target and not is_hidden) s
   where b.id = target;
  return null;
end;
$$;
create trigger reviews_refresh_rating
  after insert or update of rating, is_hidden or delete on public.reviews
  for each row execute function public.refresh_barber_rating();

-- ---------------------------------------------------------------------------
-- Slot generation (internal)
-- ---------------------------------------------------------------------------
create function public._slots_for_day(p_barber_id uuid, p_duration integer, p_day date)
returns table (starts_at timestamptz, ends_at timestamptz, available boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  tz text;
  wh record;
  step interval := interval '15 minutes';
  dur interval := make_interval(mins => p_duration);
begin
  select b.timezone into tz from public.barbers b where b.id = p_barber_id;
  if tz is null then return; end if;

  select a.start_time, a.end_time into wh
    from public.availability a
   where a.barber_id = p_barber_id and a.weekday = extract(dow from p_day)::int;
  if not found then return; end if;

  return query
  select s, s + dur,
         s >= now() + interval '60 minutes'
         and not exists (
           select 1 from public.bookings b
            where b.barber_id = p_barber_id
              and b.status in ('pending', 'confirmed')
              and b.slot && tstzrange(s, s + dur, '[)'))
    from generate_series(
           (p_day + wh.start_time) at time zone tz,
           (p_day + wh.end_time) at time zone tz - dur,
           step) as s;
end;
$$;

/** Public: slots for a service on a given local date. Exposes availability only, never booking details. */
create function public.get_available_slots(p_service_id uuid, p_day date)
returns table (starts_at timestamptz, ends_at timestamptz, available boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare svc record;
begin
  select s.barber_id, s.duration_minutes into svc
    from public.barber_services s join public.barbers b on b.id = s.barber_id
   where s.id = p_service_id and s.is_active
     and (b.status = 'active' or b.profile_id = auth.uid());
  if not found then
    raise exception 'service_unavailable' using errcode = 'P0001';
  end if;
  if p_day < current_date - 1 or p_day > current_date + 90 then
    return;
  end if;
  return query select * from public._slots_for_day(svc.barber_id, svc.duration_minutes, p_day);
end;
$$;

create function public.next_available_slot(p_barber_id uuid, p_days integer default 14)
returns timestamptz
language plpgsql stable security definer set search_path = ''
as $$
declare
  shortest integer;
  d integer;
  found_at timestamptz;
begin
  select min(duration_minutes) into shortest from public.barber_services
   where barber_id = p_barber_id and is_active;
  if shortest is null then return null; end if;
  for d in 0 .. greatest(p_days, 1) - 1 loop
    select s.starts_at into found_at
      from public._slots_for_day(p_barber_id, shortest, current_date + d) s
     where s.available order by s.starts_at limit 1;
    if found_at is not null then return found_at; end if;
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
create function public.create_booking(p_service_id uuid, p_starts_at timestamptz, p_note text default null)
returns public.bookings
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  svc record;
  local_start timestamp;
  local_end timestamp;
  result public.bookings;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select s.id, s.barber_id, s.name, s.price_minor, s.duration_minutes, s.is_active,
         b.status as barber_status, b.profile_id, b.timezone
    into svc
    from public.barber_services s join public.barbers b on b.id = s.barber_id
   where s.id = p_service_id;

  if not found or not svc.is_active or svc.barber_status <> 'active' then
    raise exception 'service_unavailable' using errcode = 'P0001';
  end if;
  if svc.profile_id = uid then
    raise exception 'cannot_book_self' using errcode = 'P0001';
  end if;
  if p_starts_at < now() + interval '60 minutes' then
    raise exception 'too_soon' using errcode = 'P0001';
  end if;
  if p_starts_at > now() + interval '90 days' then
    raise exception 'too_far_ahead' using errcode = 'P0001';
  end if;
  if p_note is not null and char_length(p_note) > 200 then
    raise exception 'note_too_long' using errcode = 'P0001';
  end if;

  local_start := p_starts_at at time zone svc.timezone;
  local_end := local_start + make_interval(mins => svc.duration_minutes);
  if extract(second from local_start) <> 0 or extract(minute from local_start)::int % 15 <> 0 then
    raise exception 'invalid_time' using errcode = 'P0001';
  end if;
  if local_end::date <> local_start::date or not exists (
       select 1 from public.availability a
        where a.barber_id = svc.barber_id
          and a.weekday = extract(dow from local_start)::int
          and a.start_time <= local_start::time
          and a.end_time >= local_end::time) then
    raise exception 'outside_working_hours' using errcode = 'P0001';
  end if;

  -- Anti-abuse: cap simultaneous open requests per customer.
  if (select count(*) from public.bookings
       where customer_id = uid and status = 'pending' and starts_at > now()) >= 5 then
    raise exception 'too_many_pending' using errcode = 'P0001';
  end if;

  begin
    insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor,
                                 duration_minutes, starts_at, ends_at, note)
    values (svc.barber_id, uid, svc.id, svc.name, svc.price_minor, svc.duration_minutes,
            p_starts_at, p_starts_at + make_interval(mins => svc.duration_minutes), nullif(btrim(p_note), ''))
    returning * into result;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  return result;
end;
$$;

create function public.respond_to_booking(p_booking_id uuid, p_accept boolean)
returns public.bookings
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.bookings;
begin
  update public.bookings b
     set status = case when p_accept then 'confirmed'::public.booking_status else 'rejected'::public.booking_status end,
         responded_at = now()
   where b.id = p_booking_id
     and b.status = 'pending'
     and b.starts_at > now()
     and public.owns_barber(b.barber_id)
  returning * into result;
  if not found then
    raise exception 'booking_not_actionable' using errcode = 'P0001';
  end if;
  return result;
end;
$$;

/**
 * Customer: may cancel pending/confirmed bookings before they start (late if < 24 h; fees come with payments).
 * Barber: may cancel confirmed bookings before they start (pending ones are rejected instead).
 */
create function public.cancel_booking(p_booking_id uuid)
returns public.bookings
language plpgsql volatile security definer set search_path = ''
as $$
declare
  bk public.bookings;
  result public.bookings;
begin
  select * into bk from public.bookings where id = p_booking_id for update;
  if not found or bk.starts_at <= now() then
    raise exception 'booking_not_actionable' using errcode = 'P0001';
  end if;

  if bk.customer_id = auth.uid() and bk.status in ('pending', 'confirmed') then
    update public.bookings set status = 'cancelled_by_customer', cancelled_at = now()
     where id = bk.id returning * into result;
  elsif public.owns_barber(bk.barber_id) and bk.status = 'confirmed' then
    update public.bookings set status = 'cancelled_by_barber', cancelled_at = now()
     where id = bk.id returning * into result;
  else
    raise exception 'booking_not_actionable' using errcode = 'P0001';
  end if;
  return result;
end;
$$;

/** Barber marks a confirmed booking as completed or no-show once it has started. */
create function public.set_booking_outcome(p_booking_id uuid, p_outcome public.booking_status)
returns public.bookings
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.bookings;
begin
  if p_outcome not in ('completed', 'no_show') then
    raise exception 'invalid_outcome' using errcode = 'P0001';
  end if;
  update public.bookings b set status = p_outcome
   where b.id = p_booking_id and b.status = 'confirmed' and b.starts_at <= now()
     and public.owns_barber(b.barber_id)
  returning * into result;
  if not found then
    raise exception 'booking_not_actionable' using errcode = 'P0001';
  end if;
  return result;
end;
$$;

/** "Erik Svensson" -> "Erik S." (privacy-friendly public name). */
create function public.short_display_name(full_name text) returns text
language sql immutable set search_path = ''
as $$
  select left(case
    when coalesce(btrim(full_name), '') = '' then 'Customer'
    when position(' ' in btrim(full_name)) = 0 then btrim(full_name)
    else split_part(btrim(full_name), ' ', 1) || ' ' ||
         upper(left(split_part(btrim(full_name), ' ', array_length(regexp_split_to_array(btrim(full_name), '\s+'), 1)), 1)) || '.'
  end, 40);
$$;

-- ---------------------------------------------------------------------------
-- Reviews: only the customer of a completed booking, once, within 60 days.
-- ---------------------------------------------------------------------------
create function public.submit_review(p_booking_id uuid, p_rating integer, p_comment text default '')
returns public.reviews
language plpgsql volatile security definer set search_path = ''
as $$
declare
  bk public.bookings;
  result public.reviews;
begin
  select * into bk from public.bookings where id = p_booking_id;
  if not found or bk.customer_id is distinct from auth.uid() or bk.status <> 'completed' then
    raise exception 'review_not_allowed' using errcode = 'P0001';
  end if;
  if bk.ends_at < now() - interval '60 days' then
    raise exception 'review_window_closed' using errcode = 'P0001';
  end if;
  if p_rating not between 1 and 5 then
    raise exception 'invalid_rating' using errcode = 'P0001';
  end if;
  begin
    insert into public.reviews (booking_id, barber_id, customer_id, rating, comment, author_name)
    values (bk.id, bk.barber_id, bk.customer_id, p_rating, left(btrim(coalesce(p_comment, '')), 1000),
            public.short_display_name((select p.full_name from public.profiles p where p.id = bk.customer_id)))
    returning * into result;
  exception when unique_violation then
    raise exception 'already_reviewed' using errcode = 'P0001';
  end;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Working hours: replace the whole week atomically.
-- p_hours: [{"weekday":1,"start":"09:00","end":"18:00"}, ...]
-- ---------------------------------------------------------------------------
create function public.set_working_hours(p_barber_id uuid, p_hours jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare h jsonb;
begin
  if not public.owns_barber(p_barber_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 7 then
    raise exception 'invalid_hours' using errcode = 'P0001';
  end if;
  for h in select * from jsonb_array_elements(p_hours) loop
    if (h ->> 'weekday') !~ '^[0-6]$'
       or (h ->> 'start') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or (h ->> 'end') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or (h ->> 'start')::time >= (h ->> 'end')::time then
      raise exception 'invalid_hours' using errcode = 'P0001';
    end if;
  end loop;

  delete from public.availability where barber_id = p_barber_id;
  insert into public.availability (barber_id, weekday, start_time, end_time)
  select p_barber_id, (x ->> 'weekday')::smallint, (x ->> 'start')::time, (x ->> 'end')::time
    from jsonb_array_elements(p_hours) x;
exception when unique_violation then
  raise exception 'invalid_hours' using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------------------
-- Search & discovery
-- ---------------------------------------------------------------------------
create function public.distance_km(lat1 double precision, lon1 double precision,
                                   lat2 double precision, lon2 double precision)
returns double precision
language sql immutable set search_path = ''
as $$
  select 2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)));
$$;

create function public.fair_rating(avg numeric, cnt integer) returns numeric
language sql immutable set search_path = ''
as $$
  select (8 * 4.5 + avg * cnt) / (8 + cnt);
$$;

/**
 * Returns matching active barbers with computed fields, in the requested order.
 * Ranking ("recommended") = fair rating 45% + proximity 30% + availability 20% + new-barber boost.
 * The client then loads full rows (services, portfolio, hours) for the returned ids.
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
  p_limit integer default 50
)
returns table (
  barber_id uuid,
  distance_km double precision,
  from_price_minor integer,
  fair_rating numeric,
  next_available timestamptz,
  is_new boolean,
  score double precision
)
language sql stable security definer set search_path = ''
as $$
  with base as (
    select b.*,
           public.distance_km(p_lat, p_lng, b.latitude, b.longitude) as dist,
           (select min(s.price_minor) from public.barber_services s where s.barber_id = b.id and s.is_active) as from_price,
           public.fair_rating(b.rating_average, b.rating_count) as fair,
           b.created_at > now() - interval '45 days' as new_barber
      from public.barbers b
     where b.status = 'active'
       and b.latitude is not null
       and exists (select 1 from public.barber_services s where s.barber_id = b.id and s.is_active)
       and (
         coalesce(btrim(p_query), '') = ''
         or position(lower(btrim(p_query)) in lower(
              concat_ws(' ', b.display_name, b.area, b.city, b.address, array_to_string(b.specialties, ' '),
                        (select string_agg(s.name, ' ') from public.barber_services s where s.barber_id = b.id and s.is_active))
            )) > 0
       )
  ),
  filtered as (
    select base.*, public.next_available_slot(base.id) as next_free
      from base
     where (p_max_price_minor is null or from_price <= p_max_price_minor)
       and (p_min_rating is null or fair >= p_min_rating)
       and (p_max_distance_km is null or dist <= p_max_distance_km)
  ),
  scored as (
    select f.*,
           (f.fair / 5) * 0.45
           + (1 / (1 + f.dist / 3)) * 0.30
           + (1 / (1 + coalesce(greatest(extract(epoch from f.next_free - now()) / 3600, 0), 24 * 14) / 24)) * 0.20
           + case when f.new_barber then 0.05 else 0 end as relevance
      from filtered f
     where not coalesce(p_available_today, false)
        or (f.next_free is not null and (f.next_free at time zone f.timezone)::date = (now() at time zone f.timezone)::date)
  )
  select id, dist, from_price, round(fair, 3), next_free, new_barber, relevance
    from scored
   order by
     case when p_sort = 'distance' then dist end asc,
     case when p_sort = 'price_low' then from_price end asc,
     case when p_sort = 'rating' then fair end desc,
     relevance desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

/** Counts a profile view. Owners viewing themselves are not counted. */
create function public.increment_profile_view(p_barber_id uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  update public.barbers set profile_views = profile_views + 1
   where id = p_barber_id and status = 'active' and profile_id is distinct from auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Execute grants. PostgreSQL grants EXECUTE on new functions to PUBLIC by
-- default, so revoke everything in the schema first, then grant explicitly.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- Helpers used inside RLS policies (from 002) must stay executable.
grant execute on function public.is_admin(), public.owns_barber(uuid), public.is_public_barber(uuid),
  public.barber_has_customer(uuid), public.is_conversation_participant(uuid)
  to anon, authenticated;

grant execute on function public.get_available_slots(uuid, date) to anon, authenticated;
grant execute on function public.next_available_slot(uuid, integer) to anon, authenticated;
grant execute on function public.search_barbers(double precision, double precision, text, integer, numeric,
                                                double precision, boolean, text, integer) to anon, authenticated;
grant execute on function public.increment_profile_view(uuid) to anon, authenticated;
grant execute on function public.distance_km(double precision, double precision, double precision, double precision),
                          public.fair_rating(numeric, integer) to anon, authenticated;

grant execute on function public.create_booking(uuid, timestamptz, text) to authenticated;
grant execute on function public.respond_to_booking(uuid, boolean) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
grant execute on function public.set_booking_outcome(uuid, public.booking_status) to authenticated;
grant execute on function public.submit_review(uuid, integer, text) to authenticated;
grant execute on function public.set_working_hours(uuid, jsonb) to authenticated;
