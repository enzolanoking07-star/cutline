-- =============================================================================
-- Cut requests: a customer posts what they want (photo, budget, day, area);
-- barbers answer with a time and a price; the customer picks one answer and it
-- becomes a confirmed booking.
--
-- Privacy and abuse:
--  * Tables have no client grants: everything goes through the functions below.
--  * Barbers see the area only. A home address stays private and is copied to
--    the booking only for the barber the customer picks.
--  * At most 3 open requests per customer, 10 new per day; 30 answers per
--    barber per day. Requests end on their day.
--  * Barbers can report a request; 3 reports hide it until an admin looks.
--
-- Safe to run more than once.
-- =============================================================================

alter type public.report_target add value if not exists 'cut_request';

create table if not exists public.cut_requests (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null references public.profiles (id) on delete cascade,
  image_path    text check (image_path is null or char_length(image_path) <= 200),
  budget_minor  integer not null check (budget_minor between 5000 and 300000),
  wanted_date   date not null,
  area          text not null check (char_length(area) between 2 and 60),
  city          text not null check (char_length(city) between 2 and 60),
  location_type text not null default 'salon' check (location_type in ('salon', 'customer_home', 'agreed')),
  clientele     text not null default 'men' check (clientele in ('men', 'women', 'kids')),
  note          text check (note is null or char_length(note) <= 200),
  status        text not null default 'open' check (status in ('open', 'booked', 'cancelled', 'removed')),
  booking_id    uuid references public.bookings (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists cut_requests_open_idx on public.cut_requests (wanted_date) where status = 'open';
create index if not exists cut_requests_customer_idx on public.cut_requests (customer_id, created_at desc);

create table if not exists public.cut_request_addresses (
  request_id uuid primary key references public.cut_requests (id) on delete cascade,
  address    text not null check (char_length(address) between 5 and 120)
);

create table if not exists public.cut_offers (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.cut_requests (id) on delete cascade,
  barber_id   uuid not null references public.barbers (id) on delete cascade,
  service_id  uuid not null references public.barber_services (id) on delete cascade,
  price_minor integer not null check (price_minor between 5000 and 300000),
  starts_at   timestamptz not null,
  message     text check (message is null or char_length(message) <= 200),
  status      text not null default 'sent' check (status in ('sent', 'accepted', 'declined', 'withdrawn')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (request_id, barber_id)
);
create index if not exists cut_offers_barber_idx on public.cut_offers (barber_id, created_at desc);

alter table public.cut_requests enable row level security;
alter table public.cut_request_addresses enable row level security;
alter table public.cut_offers enable row level security;
revoke all on public.cut_requests, public.cut_request_addresses, public.cut_offers from public, anon, authenticated;

-- New notification types.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'booking_requested', 'booking_confirmed', 'booking_declined', 'booking_expired',
  'booking_cancelled', 'booking_reminder', 'review_request', 'review_received',
  'review_reply', 'barber_approved', 'barber_suspended',
  'chat_request', 'chat_accepted', 'chat_declined', 'chat_message',
  'cut_offer', 'cut_offer_accepted'));

-- Today in Sweden (requests are for a calendar day there).
create or replace function public._today_se() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Stockholm')::date $$;

-- The signed-in user's active barber profile, or null.
create or replace function public._my_active_barber()
returns public.barbers
language sql stable security definer set search_path = ''
as $$ select b.* from public.barbers b where b.profile_id = auth.uid() and b.status = 'active' limit 1 $$;
revoke all on function public._my_active_barber() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customer: post, list, cancel, accept
-- ---------------------------------------------------------------------------
drop function if exists public.create_cut_request(text, integer, date, text, text, text, text, text, text);
create function public.create_cut_request(
  p_image_path text,
  p_budget_minor integer,
  p_wanted_date date,
  p_area text,
  p_city text,
  p_location_type text default 'salon',
  p_clientele text default 'men',
  p_note text default null,
  p_address text default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clean_area text := btrim(coalesce(p_area, ''));
  clean_city text := btrim(coalesce(p_city, ''));
  clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  home text := nullif(btrim(coalesce(p_address, '')), '');
  img text;
  result uuid;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles p where p.id = uid and p.role = 'customer') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if p_budget_minor is null or p_budget_minor not between 5000 and 300000 then
    raise exception 'invalid_budget' using errcode = 'P0001';
  end if;
  if p_wanted_date is null or p_wanted_date < public._today_se() or p_wanted_date > public._today_se() + 30 then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;
  if char_length(clean_area) not between 2 and 60 or char_length(clean_city) not between 2 and 60 then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if coalesce(p_location_type, '') not in ('salon', 'customer_home', 'agreed')
     or coalesce(p_clientele, '') not in ('men', 'women', 'kids') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if clean_note is not null and char_length(clean_note) > 200 then
    raise exception 'note_too_long' using errcode = 'P0001';
  end if;
  if p_location_type = 'customer_home' and (home is null or char_length(home) not between 5 and 120) then
    raise exception 'address_required' using errcode = 'P0001';
  end if;
  if p_image_path is not null then
    perform public._require_own_upload('portfolio', p_image_path);
    img := 'portfolio/' || p_image_path;
  end if;

  if (select count(*) from public.cut_requests
       where customer_id = uid and status = 'open' and wanted_date >= public._today_se()) >= 3 then
    raise exception 'too_many_open_requests' using errcode = 'P0001';
  end if;
  if (select count(*) from public.cut_requests
       where customer_id = uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.cut_requests (customer_id, image_path, budget_minor, wanted_date, area, city,
                                   location_type, clientele, note)
  values (uid, img, p_budget_minor, p_wanted_date, clean_area, clean_city, p_location_type, p_clientele, clean_note)
  returning id into result;
  if p_location_type = 'customer_home' then
    insert into public.cut_request_addresses (request_id, address) values (result, home);
  end if;
  return result;
end;
$$;
revoke all on function public.create_cut_request(text, integer, date, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_cut_request(text, integer, date, text, text, text, text, text, text) to authenticated;

-- The customer's own requests (last 60 days) with all answers.
drop function if exists public.get_my_cut_requests();
create function public.get_my_cut_requests()
returns table (
  id uuid, image_path text, budget_minor integer, wanted_date date, area text, city text,
  location_type text, clientele text, note text, status text, booking_id uuid, created_at timestamptz,
  address text, offers jsonb
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.image_path, r.budget_minor, r.wanted_date, r.area, r.city,
         r.location_type, r.clientele, r.note,
         case when r.status = 'open' and r.wanted_date < public._today_se() then 'expired' else r.status end,
         r.booking_id, r.created_at,
         (select a.address from public.cut_request_addresses a where a.request_id = r.id),
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', o.id, 'barber_id', o.barber_id, 'barber_name', b.display_name,
                    'barber_avatar', b.avatar_url, 'barber_level', b.level,
                    'rating_average', b.rating_average, 'rating_count', b.rating_count,
                    'service_name', s.name, 'duration_minutes', s.duration_minutes,
                    'price_minor', o.price_minor, 'starts_at', o.starts_at,
                    'message', o.message, 'status', o.status, 'created_at', o.created_at)
                  order by o.created_at)
             from public.cut_offers o
             join public.barbers b on b.id = o.barber_id
             join public.barber_services s on s.id = o.service_id
            where o.request_id = r.id and o.status in ('sent', 'accepted') and b.status = 'active'), '[]'::jsonb)
    from public.cut_requests r
   where r.customer_id = auth.uid()
     and r.status <> 'removed'
     and r.created_at > now() - interval '60 days'
   order by r.created_at desc
   limit 30;
$$;
revoke all on function public.get_my_cut_requests() from public, anon;
grant execute on function public.get_my_cut_requests() to authenticated;

create or replace function public.cancel_cut_request(p_request_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.cut_requests set status = 'cancelled'
   where id = p_request_id and customer_id = auth.uid() and status = 'open';
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  delete from public.cut_request_addresses where request_id = p_request_id;
  update public.cut_offers set status = 'declined', updated_at = now()
   where request_id = p_request_id and status = 'sent';
end;
$$;
revoke all on function public.cancel_cut_request(uuid) from public, anon;
grant execute on function public.cancel_cut_request(uuid) to authenticated;

-- Customer picks an answer: it becomes a confirmed booking at the offered price.
create or replace function public.accept_cut_offer(p_offer_id uuid)
returns public.bookings
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  ofr record;
  result public.bookings;
  who text;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select o.id, o.request_id, o.barber_id, o.price_minor, o.starts_at, o.status,
         r.customer_id, r.status as request_status, r.location_type,
         s.id as service_id, s.name as service_name, s.duration_minutes, s.is_active,
         b.status as barber_status, b.profile_id as barber_profile, b.timezone
    into ofr
    from public.cut_offers o
    join public.cut_requests r on r.id = o.request_id
    join public.barber_services s on s.id = o.service_id
    join public.barbers b on b.id = o.barber_id
   where o.id = p_offer_id
   for update of r;

  if not found or ofr.customer_id <> uid then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if ofr.request_status <> 'open' or ofr.status <> 'sent' then
    raise exception 'offer_unavailable' using errcode = 'P0001';
  end if;
  if ofr.barber_status <> 'active' or not ofr.is_active or ofr.starts_at < now() + interval '30 minutes' then
    raise exception 'offer_unavailable' using errcode = 'P0001';
  end if;

  begin
    insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor,
                                 duration_minutes, starts_at, ends_at, status, responded_at, location_type)
    values (ofr.barber_id, uid, ofr.service_id, ofr.service_name, ofr.price_minor, ofr.duration_minutes,
            ofr.starts_at, ofr.starts_at + make_interval(mins => ofr.duration_minutes), 'confirmed', now(), ofr.location_type)
    returning * into result;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;

  if ofr.location_type = 'customer_home' then
    insert into public.booking_addresses (booking_id, address)
    select result.id, a.address from public.cut_request_addresses a where a.request_id = ofr.request_id;
  end if;
  delete from public.cut_request_addresses where request_id = ofr.request_id;

  update public.cut_requests set status = 'booked', booking_id = result.id where id = ofr.request_id;
  update public.cut_offers set status = 'accepted', updated_at = now() where id = ofr.id;
  update public.cut_offers set status = 'declined', updated_at = now()
   where request_id = ofr.request_id and id <> ofr.id and status = 'sent';

  select coalesce(public.short_display_name(p.full_name), 'En kund') into who from public.profiles p where p.id = uid;
  perform public._notify(ofr.barber_profile, 'cut_offer_accepted', 'Kunden valde dig',
    coalesce(who, 'En kund') || ' · ' || ofr.service_name || ' · ' || public._booking_when(ofr.starts_at, ofr.timezone),
    result.id, ofr.barber_id);
  return result;
end;
$$;
revoke all on function public.accept_cut_offer(uuid) from public, anon;
grant execute on function public.accept_cut_offer(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Barber: list open requests, answer, withdraw
-- ---------------------------------------------------------------------------
drop function if exists public.list_open_cut_requests();
create function public.list_open_cut_requests()
returns table (
  id uuid, image_path text, budget_minor integer, wanted_date date, area text, city text,
  location_type text, clientele text, note text, created_at timestamptz, customer_name text,
  offer_count bigint, my_offer_status text, my_offer_price integer, my_offer_starts_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  me public.barbers := public._my_active_barber();
begin
  if me.id is null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  return query
  select r.id, r.image_path, r.budget_minor, r.wanted_date, r.area, r.city,
         r.location_type, r.clientele, r.note, r.created_at,
         coalesce(public.short_display_name(p.full_name), 'Kund'),
         (select count(*) from public.cut_offers o where o.request_id = r.id and o.status = 'sent'),
         mo.status, mo.price_minor, mo.starts_at
    from public.cut_requests r
    left join public.profiles p on p.id = r.customer_id
    left join public.cut_offers mo on mo.request_id = r.id and mo.barber_id = me.id
   where r.status = 'open' and r.wanted_date >= public._today_se()
   order by r.wanted_date, r.created_at
   limit 100;
end;
$$;
revoke all on function public.list_open_cut_requests() from public, anon;
grant execute on function public.list_open_cut_requests() to authenticated;

drop function if exists public.make_cut_offer(uuid, uuid, timestamptz, integer, text);
create function public.make_cut_offer(
  p_request_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_price_minor integer,
  p_message text default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me public.barbers := public._my_active_barber();
  r public.cut_requests;
  svc public.barber_services;
  clean_msg text := nullif(btrim(coalesce(p_message, '')), '');
  existing public.cut_offers;
  result uuid;
begin
  if me.id is null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select * into r from public.cut_requests where id = p_request_id;
  if not found or r.status <> 'open' or r.wanted_date < public._today_se() then
    raise exception 'request_closed' using errcode = 'P0001';
  end if;
  if r.customer_id = me.profile_id then
    raise exception 'cannot_book_self' using errcode = 'P0001';
  end if;
  select * into svc from public.barber_services where id = p_service_id and barber_id = me.id and is_active;
  if not found then
    raise exception 'service_unavailable' using errcode = 'P0001';
  end if;
  if not (r.location_type = any (me.service_locations)) then
    raise exception 'location_unavailable' using errcode = 'P0001';
  end if;
  if p_starts_at is null or (p_starts_at at time zone me.timezone)::date <> r.wanted_date then
    raise exception 'invalid_time' using errcode = 'P0001';
  end if;
  if p_starts_at < now() + interval '60 minutes' then
    raise exception 'too_soon' using errcode = 'P0001';
  end if;
  if p_price_minor is null or p_price_minor not between 5000 and 300000 then
    raise exception 'invalid_price' using errcode = 'P0001';
  end if;
  if clean_msg is not null and char_length(clean_msg) > 200 then
    raise exception 'note_too_long' using errcode = 'P0001';
  end if;

  select * into existing from public.cut_offers where request_id = r.id and barber_id = me.id;
  if found and existing.status = 'accepted' then
    raise exception 'offer_unavailable' using errcode = 'P0001';
  end if;
  if not found and (select count(*) from public.cut_offers
                     where barber_id = me.id and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.cut_offers (request_id, barber_id, service_id, price_minor, starts_at, message)
  values (r.id, me.id, svc.id, p_price_minor, p_starts_at, clean_msg)
  on conflict (request_id, barber_id) do update
     set service_id = excluded.service_id, price_minor = excluded.price_minor, starts_at = excluded.starts_at,
         message = excluded.message, status = 'sent', updated_at = now()
  returning id into result;

  perform public._notify(r.customer_id, 'cut_offer', 'Nytt svar på din förfrågan',
    me.display_name || ' kan ta den · ' || (p_price_minor / 100) || ' kr · ' || public._booking_when(p_starts_at, me.timezone),
    null, me.id);
  return result;
end;
$$;
revoke all on function public.make_cut_offer(uuid, uuid, timestamptz, integer, text) from public, anon;
grant execute on function public.make_cut_offer(uuid, uuid, timestamptz, integer, text) to authenticated;

create or replace function public.withdraw_cut_offer(p_request_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me public.barbers := public._my_active_barber();
begin
  update public.cut_offers set status = 'withdrawn', updated_at = now()
   where request_id = p_request_id and barber_id = me.id and status = 'sent';
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.withdraw_cut_offer(uuid) from public, anon;
grant execute on function public.withdraw_cut_offer(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Reports: barbers can report a request; 3 open reports hide it
-- ---------------------------------------------------------------------------
create or replace function public.report_content(
  p_target_type public.report_target,
  p_target_id uuid,
  p_reason text,
  p_details text default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_details text := nullif(btrim(coalesce(p_details, '')), '');
  visible boolean;
  existing uuid;
  result uuid;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_reason is null or p_reason not in ('spam', 'offensive', 'fake', 'inappropriate_photo', 'scam', 'other') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if clean_details is not null and char_length(clean_details) > 1000 then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  -- The target must exist, be visible to the reporter, and not be their own.
  visible := case p_target_type::text
    when 'review' then exists (
      select 1 from public.reviews r
       where r.id = p_target_id and not r.is_hidden and r.customer_id <> me
         and (public.is_public_barber(r.barber_id) or public.owns_barber(r.barber_id)))
    when 'barber' then exists (
      select 1 from public.barbers b where b.id = p_target_id and b.status = 'active' and b.profile_id <> me)
    when 'profile' then p_target_id <> me and exists (
      select 1 from public.bookings bk join public.barbers b on b.id = bk.barber_id
       where (bk.customer_id = p_target_id and b.profile_id = me)
          or (bk.customer_id = me and b.profile_id = p_target_id))
    when 'message' then exists (
      select 1 from public.messages m
       where m.id = p_target_id and m.sender_id <> me and public.is_conversation_participant(m.conversation_id))
    when 'cut_request' then (public._my_active_barber()).id is not null and exists (
      select 1 from public.cut_requests cr where cr.id = p_target_id and cr.status = 'open' and cr.customer_id <> me)
    else false
  end;
  if not visible then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;

  select id into existing from public.reports
   where reporter_id = me and target_type = p_target_type and target_id = p_target_id
     and status in ('open', 'reviewing');
  if found then
    return existing;  -- idempotent: already reported and still open
  end if;

  if (select count(*) from public.reports where reporter_id = me and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason, details)
  values (me, p_target_type, p_target_id, p_reason, clean_details)
  returning id into result;

  if p_target_type::text = 'cut_request' and (
       select count(distinct reporter_id) from public.reports
        where target_type = p_target_type and target_id = p_target_id and status in ('open', 'reviewing')) >= 3 then
    update public.cut_requests set status = 'removed' where id = p_target_id and status = 'open';
  end if;
  return result;
end;
$$;

-- Admin: remove or restore a request.
create or replace function public.admin_set_cut_request_removed(p_request_id uuid, p_removed boolean, p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform public._require_admin();
  if p_removed and nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  update public.cut_requests
     set status = case when p_removed then 'removed' else 'open' end
   where id = p_request_id and status in ('open', 'removed');
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform public._audit(case when p_removed then 'cut_request.remove' else 'cut_request.restore' end,
                        'cut_request', p_request_id, p_reason);
end;
$$;
revoke all on function public.admin_set_cut_request_removed(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_cut_request_removed(uuid, boolean, text) to authenticated;

create or replace function public.admin_list_reports(p_status public.report_status default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, target_type public.report_target, target_id uuid, reason text, details text, status public.report_status,
               resolution_note text, created_at timestamptz, resolved_at timestamptz, reporter_name text, target_label text,
               target_excerpt text, target_barber_id uuid, target_hidden boolean, reports_on_target bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._require_admin();
  return query
  select r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.resolution_note, r.created_at, r.resolved_at,
         rp.full_name,
         case r.target_type::text
           when 'review'  then (select 'Review by ' || rv.author_name || ' of ' || b.display_name || ' (' || rv.rating || '★)'
                                  from public.reviews rv join public.barbers b on b.id = rv.barber_id where rv.id = r.target_id)
           when 'barber'  then (select 'Barber ' || b.display_name from public.barbers b where b.id = r.target_id)
           when 'profile' then (select 'User ' || p.full_name from public.profiles p where p.id = r.target_id)
           when 'message' then 'Message'
           when 'cut_request' then (select 'Cut request by ' || coalesce(p.full_name, 'deleted') || ' · ' || cr.area
                                      from public.cut_requests cr left join public.profiles p on p.id = cr.customer_id
                                     where cr.id = r.target_id)
         end,
         case r.target_type::text
           when 'review'  then (select left(rv.comment, 280) from public.reviews rv where rv.id = r.target_id)
           when 'barber'  then (select left(b.bio, 280) from public.barbers b where b.id = r.target_id)
           when 'message' then (select left(m.body, 280) from public.messages m where m.id = r.target_id)
           when 'cut_request' then (select left(coalesce(cr.note, '') || coalesce(' [image: ' || cr.image_path || ']', ''), 280)
                                      from public.cut_requests cr where cr.id = r.target_id)
           else null
         end,
         case r.target_type::text
           when 'review' then (select rv.barber_id from public.reviews rv where rv.id = r.target_id)
           when 'barber' then r.target_id
           else null
         end,
         case r.target_type::text
           when 'review' then (select rv.is_hidden from public.reviews rv where rv.id = r.target_id)
           when 'cut_request' then (select cr.status = 'removed' from public.cut_requests cr where cr.id = r.target_id)
           else null
         end,
         (select count(*) from public.reports o where o.target_type = r.target_type and o.target_id = r.target_id)
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
   where (p_status is null and r.status in ('open', 'reviewing')) or r.status = p_status
   order by r.created_at asc
   limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
