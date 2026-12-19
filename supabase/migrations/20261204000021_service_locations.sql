-- =============================================================================
-- Where the cut happens, and private addresses.
--
--  * barbers.service_locations: 'salon' (at the barber's place), 'customer_home'
--    (the barber comes to the customer) and/or 'agreed' (decided together).
--  * A barber's exact street address and coordinates move to a private table.
--    The public row keeps an empty address and coordinates rounded to about
--    1 km, so the map and distances stay useful but never point at a home.
--  * The customer picks a place when booking. A home address is kept in a
--    private table too.
--  * get_booking_place() shows the exact place only to the two parties, and
--    only once the barber has confirmed (the barber may see the customer's
--    address while deciding).
--
-- Safe to run more than once.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Barber: where they cut
-- ---------------------------------------------------------------------------
alter table public.barbers add column if not exists service_locations text[] not null default '{salon}';
alter table public.barbers drop constraint if exists barbers_service_locations_check;
alter table public.barbers add constraint barbers_service_locations_check
  check (cardinality(service_locations) between 1 and 3
         and service_locations <@ array['salon', 'customer_home', 'agreed']);
grant update (service_locations) on public.barbers to authenticated;

-- ---------------------------------------------------------------------------
-- Barber: private exact location (no grants: only security definer code reads it)
-- ---------------------------------------------------------------------------
create table if not exists public.barber_locations (
  barber_id  uuid primary key references public.barbers (id) on delete cascade deferrable initially deferred,
  address    text not null default '' check (char_length(address) <= 120),
  latitude   double precision check (latitude between -90 and 90),
  longitude  double precision check (longitude between -180 and 180),
  updated_at timestamptz not null default now()
);
alter table public.barber_locations enable row level security;
revoke all on public.barber_locations from public, anon, authenticated;

create or replace function public.barbers_hide_location()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  new_coords boolean;
begin
  new_coords := tg_op = 'INSERT'
             or new.latitude is distinct from old.latitude
             or new.longitude is distinct from old.longitude;

  if new.address <> '' or new_coords then
    insert into public.barber_locations as bl (barber_id, address, latitude, longitude)
    values (new.id, new.address, new.latitude, new.longitude)
    on conflict (barber_id) do update
       set address    = case when excluded.address <> '' then excluded.address else bl.address end,
           latitude   = case when new_coords then excluded.latitude else bl.latitude end,
           longitude  = case when new_coords then excluded.longitude else bl.longitude end,
           updated_at = now();
  end if;

  new.address := '';
  if new_coords then
    new.latitude := round(new.latitude::numeric, 2)::double precision;
    new.longitude := round(new.longitude::numeric, 2)::double precision;
  end if;
  return new;
end;
$$;
revoke all on function public.barbers_hide_location() from public, anon, authenticated;

drop trigger if exists barbers_hide_location on public.barbers;
create trigger barbers_hide_location
  before insert or update of address, latitude, longitude on public.barbers
  for each row execute function public.barbers_hide_location();

-- Existing barbers: copy the exact values, then blank/round the public row.
insert into public.barber_locations (barber_id, address, latitude, longitude)
select id, address, latitude, longitude
  from public.barbers
 where address <> '' or latitude <> round(latitude::numeric, 2)::double precision
    or longitude <> round(longitude::numeric, 2)::double precision
on conflict (barber_id) do nothing;

alter table public.barbers disable trigger barbers_hide_location;
update public.barbers
   set address = '',
       latitude = round(latitude::numeric, 2)::double precision,
       longitude = round(longitude::numeric, 2)::double precision
 where address <> '' or latitude <> round(latitude::numeric, 2)::double precision
    or longitude <> round(longitude::numeric, 2)::double precision;
alter table public.barbers enable trigger barbers_hide_location;

-- The owner's own edit form.
create or replace function public.get_my_barber_location()
returns table (address text, latitude double precision, longitude double precision)
language sql stable security definer set search_path = ''
as $$
  select bl.address, bl.latitude, bl.longitude
    from public.barber_locations bl
    join public.barbers b on b.id = bl.barber_id
   where b.profile_id = auth.uid();
$$;
revoke all on function public.get_my_barber_location() from public, anon;
grant execute on function public.get_my_barber_location() to authenticated;

-- ---------------------------------------------------------------------------
-- Booking: chosen place, and the customer's private home address
-- ---------------------------------------------------------------------------
alter table public.bookings add column if not exists location_type text not null default 'salon';
alter table public.bookings drop constraint if exists bookings_location_type_check;
alter table public.bookings add constraint bookings_location_type_check
  check (location_type in ('salon', 'customer_home', 'agreed'));

create table if not exists public.booking_addresses (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  address    text not null check (char_length(address) between 5 and 120)
);
alter table public.booking_addresses enable row level security;
revoke all on public.booking_addresses from public, anon, authenticated;

drop function if exists public.create_booking(uuid, timestamptz, text);
drop function if exists public.create_booking(uuid, timestamptz, text, text, text);

create function public.create_booking(
  p_service_id uuid,
  p_starts_at timestamptz,
  p_note text default null,
  p_location_type text default 'salon',
  p_customer_address text default null
)
returns public.bookings
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  svc record;
  local_start timestamp;
  local_end timestamp;
  place text := coalesce(p_location_type, 'salon');
  home text := nullif(btrim(coalesce(p_customer_address, '')), '');
  result public.bookings;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select s.id, s.barber_id, s.name, s.price_minor, s.duration_minutes, s.is_active,
         b.status as barber_status, b.profile_id, b.timezone, b.service_locations
    into svc
    from public.barber_services s join public.barbers b on b.id = s.barber_id
   where s.id = p_service_id;

  if not found or not svc.is_active or svc.barber_status <> 'active' then
    raise exception 'service_unavailable' using errcode = 'P0001';
  end if;
  if svc.profile_id = uid then
    raise exception 'cannot_book_self' using errcode = 'P0001';
  end if;
  if not (place = any (svc.service_locations)) then
    raise exception 'location_unavailable' using errcode = 'P0001';
  end if;
  if place = 'customer_home' and (home is null or char_length(home) not between 5 and 120) then
    raise exception 'address_required' using errcode = 'P0001';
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
                                 duration_minutes, starts_at, ends_at, note, location_type)
    values (svc.barber_id, uid, svc.id, svc.name, svc.price_minor, svc.duration_minutes,
            p_starts_at, p_starts_at + make_interval(mins => svc.duration_minutes),
            nullif(btrim(p_note), ''), place)
    returning * into result;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;

  if place = 'customer_home' then
    insert into public.booking_addresses (booking_id, address) values (result.id, home);
  end if;
  return result;
end;
$$;
revoke all on function public.create_booking(uuid, timestamptz, text, text, text) from public, anon;
grant execute on function public.create_booking(uuid, timestamptz, text, text, text) to authenticated;

-- The exact place of one booking, for its two parties.
--   salon:          the barber's address, to the customer once confirmed (always to the barber)
--   customer_home:  the customer's address, to the barber while pending/confirmed (always to the customer)
--   agreed:         no address; they agree in the chat
create or replace function public.get_booking_place(p_booking_id uuid)
returns table (location_type text, address text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  bk record;
  is_customer boolean;
  is_barber boolean;
begin
  select b.id, b.status, b.location_type, b.customer_id, b.barber_id, br.profile_id as barber_profile
    into bk
    from public.bookings b join public.barbers br on br.id = b.barber_id
   where b.id = p_booking_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  is_customer := bk.customer_id = uid;
  is_barber := bk.barber_profile = uid;
  if not (is_customer or is_barber) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  location_type := bk.location_type;
  address := null;
  if bk.location_type = 'salon' and (is_barber or bk.status = 'confirmed') then
    select nullif(bl.address, '') into address from public.barber_locations bl where bl.barber_id = bk.barber_id;
  elsif bk.location_type = 'customer_home' and (is_customer or bk.status in ('pending', 'confirmed')) then
    select ba.address into address from public.booking_addresses ba where ba.booking_id = bk.id;
  end if;
  return next;
end;
$$;
revoke all on function public.get_booking_place(uuid) from public, anon;
grant execute on function public.get_booking_place(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Reminder text: the real place (it goes only to the booking's customer)
-- ---------------------------------------------------------------------------
create or replace function public.run_scheduled_jobs()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  expired int;
  reminded int := 0;
  r record;
  place text;
begin
  -- Unanswered requests whose time has passed are released (flag tells the trigger why).
  perform set_config('cutline.expiring', 'on', true);
  update public.bookings set status = 'rejected', responded_at = now()
   where status = 'pending' and starts_at <= now();
  get diagnostics expired = row_count;
  perform set_config('cutline.expiring', 'off', true);

  -- Reminders ~24 h before confirmed appointments (once).
  for r in
    update public.bookings bk set reminder_sent_at = now()
      from public.barbers b
     where b.id = bk.barber_id and bk.status = 'confirmed' and bk.reminder_sent_at is null
       and bk.starts_at between now() + interval '2 hours' and now() + interval '24 hours'
    returning bk.id, bk.customer_id, bk.starts_at, bk.service_name, bk.location_type,
              b.id as barber_id, b.display_name, b.timezone
  loop
    place := case r.location_type
               when 'customer_home' then 'Hemma hos dig'
               when 'agreed' then 'Plats enligt chatten'
               else coalesce((select nullif(bl.address, '') from public.barber_locations bl
                               where bl.barber_id = r.barber_id), 'Hos frisören')
             end;
    perform public._notify(r.customer_id, 'booking_reminder', 'Påminnelse: ' || r.service_name,
      r.display_name || ' · ' || public._booking_when(r.starts_at, r.timezone) || ' · ' || place, r.id, r.barber_id);
    reminded := reminded + 1;
  end loop;

  return jsonb_build_object('expired', expired, 'reminded', reminded);
end;
$$;

-- ---------------------------------------------------------------------------
-- Account deletion also removes the private location
-- ---------------------------------------------------------------------------
create or replace function public.prepare_account_deletion(p_user_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  -- Customer side: cancel future requests/appointments.
  update public.bookings
     set status = 'cancelled_by_customer', cancelled_at = now()
   where customer_id = p_user_id and status in ('pending', 'confirmed') and starts_at > now();

  -- Barber side: release customers' future appointments and hide the public profile.
  update public.bookings bk
     set status = case when bk.status = 'pending' then 'rejected'::public.booking_status
                       else 'cancelled_by_barber'::public.booking_status end,
         cancelled_at = case when bk.status = 'confirmed' then now() else bk.cancelled_at end,
         responded_at = case when bk.status = 'pending' then now() else bk.responded_at end
    from public.barbers b
   where b.id = bk.barber_id and b.profile_id = p_user_id
     and bk.status in ('pending', 'confirmed') and bk.starts_at > now();

  update public.barbers
     set status = 'suspended', avatar_url = null, cover_url = null, bio = '', address = ''
   where profile_id = p_user_id;

  delete from public.barber_locations bl
   using public.barbers b
   where b.id = bl.barber_id and b.profile_id = p_user_id;

  -- Customers' home addresses on their bookings.
  delete from public.booking_addresses ba
   using public.bookings bk
   where bk.id = ba.booking_id and bk.customer_id = p_user_id;

  -- Portfolio images are personal data of the barber.
  delete from public.barber_portfolio bp
   using public.barbers b
   where b.id = bp.barber_id and b.profile_id = p_user_id;
end;
$$;
revoke execute on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
