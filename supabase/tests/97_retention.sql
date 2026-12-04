-- Retention: purge_expired_data() removes or anonymises old personal data and nothing else.
begin;

do $$
declare
  oskar uuid := 'c0000000-0000-4000-8000-000000000001';
  adam uuid := 'a0000000-0000-4000-8000-000000000001';
  adam_barber uuid := 'b0000000-0000-4000-8000-000000000001';
  old_booking uuid;
  recent_booking uuid;
  views_before integer := (select profile_views from public.barbers where id = adam_barber);
  r jsonb;
begin
  -- An old finished booking (4 years ago) and a recent one, both Oskar's.
  select id into old_booking from public.bookings where customer_id = oskar order by starts_at limit 1;
  select id into recent_booking from public.bookings where customer_id = oskar and id <> old_booking order by starts_at limit 1;
  if old_booking is null or recent_booking is null then raise exception 'seed has too few bookings for Oskar'; end if;
  update public.bookings
     set status = 'completed', starts_at = now() - interval '4 years', ends_at = now() - interval '4 years' + interval '45 minutes',
         note = 'Kort på sidorna'
   where id = old_booking;
  -- Moving the booking to 'completed' above sends a review request; clear it so the
  -- check below sees only what the purge itself does.
  delete from public.notifications where booking_id = old_booking;

  insert into public.notifications (user_id, type, title, created_at) values
    (oskar, 'booking_confirmed', 'gammal', now() - interval '13 months'),
    (oskar, 'booking_confirmed', 'ny', now() - interval '11 months');
  insert into public.reports (reporter_id, target_type, target_id, reason, status, resolved_at) values
    (oskar, 'barber', adam_barber, 'old closed', 'resolved', now() - interval '13 months'),
    (oskar, 'barber', adam_barber, 'old dismissed', 'dismissed', now() - interval '2 years');
  insert into public.reports (reporter_id, target_type, target_id, reason, status, created_at) values
    (adam, 'profile', oskar, 'old but still open', 'open', now() - interval '3 years');
  insert into public.audit_log (action, target_type, created_at) values
    ('old_action', 'test', now() - interval '25 months'),
    ('new_action', 'test', now() - interval '23 months');
  insert into public.push_tokens (token, user_id, platform, last_seen_at) values
    ('ExponentPushToken[stale-0001]', oskar, 'ios', now() - interval '13 months'),
    ('ExponentPushToken[fresh-0001]', oskar, 'ios', now() - interval '1 day');
  insert into public.profile_view_events (barber_id, viewer_id, day) values
    (adam_barber, oskar, current_date - 10),
    (adam_barber, oskar, current_date);
  insert into public.stripe_events (event_id, type, received_at) values
    ('evt_old0001', 'payment_intent.succeeded', now() - interval '100 days'),
    ('evt_new0001', 'payment_intent.succeeded', now() - interval '10 days');
end $$;

-- Users cannot run the purge or read the settings unless admin.
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c0000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
  begin
    perform public.purge_expired_data();
    raise exception 'authenticated could purge';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.retention_settings) then raise exception 'customer can read retention settings'; end if;
end $$;
reset role;
set local role anon;
do $$
begin
  perform public.purge_expired_data();
  raise exception 'anon could purge';
exception when insufficient_privilege then null; end $$;
reset role;

-- The service role runs it.
set local role service_role;
do $$
declare
  r jsonb;
begin
  begin
    perform public.purge_expired_data(0);
    raise exception 'batch 0 accepted';
  exception when sqlstate 'P0001' then null; end;
  r := public.purge_expired_data();
  perform set_config('test.result', r::text, true);
end $$;
reset role;

do $$
declare
  oskar uuid := 'c0000000-0000-4000-8000-000000000001';
  r jsonb := current_setting('test.result')::jsonb;
  notif_before integer;
begin
  -- Old booking: anonymised, still there, status unchanged; recent ones untouched.
  if exists (select 1 from public.bookings where starts_at < now() - interval '3 years' and (customer_id is not null or note is not null)) then
    raise exception 'old booking not anonymised';
  end if;
  if not exists (select 1 from public.bookings where starts_at < now() - interval '3 years' and status = 'completed') then
    raise exception 'old booking deleted or status changed';
  end if;
  if not exists (select 1 from public.bookings where customer_id = oskar) then raise exception 'recent bookings lost'; end if;
  -- Anonymising sent no notification.
  if exists (select 1 from public.notifications where created_at > now() - interval '1 minute' and booking_id in
             (select id from public.bookings where starts_at < now() - interval '3 years')) then
    raise exception 'anonymising sent a notification';
  end if;

  if exists (select 1 from public.notifications where title = 'gammal') then raise exception 'old notification kept'; end if;
  if not exists (select 1 from public.notifications where title = 'ny') then raise exception 'recent notification deleted'; end if;
  if exists (select 1 from public.reports where reason in ('old closed', 'old dismissed')) then raise exception 'old closed report kept'; end if;
  if not exists (select 1 from public.reports where reason = 'old but still open') then raise exception 'open report deleted'; end if;
  if exists (select 1 from public.audit_log where action = 'old_action') then raise exception 'old audit entry kept'; end if;
  if not exists (select 1 from public.audit_log where action = 'new_action') then raise exception 'recent audit entry deleted'; end if;
  if exists (select 1 from public.push_tokens where token = 'ExponentPushToken[stale-0001]') then raise exception 'stale token kept'; end if;
  if not exists (select 1 from public.push_tokens where token = 'ExponentPushToken[fresh-0001]') then raise exception 'fresh token deleted'; end if;
  if exists (select 1 from public.profile_view_events where day = current_date - 10) then raise exception 'old view event kept'; end if;
  if not exists (select 1 from public.profile_view_events where day = current_date) then raise exception 'today''s view event deleted'; end if;
  if exists (select 1 from public.stripe_events where event_id = 'evt_old0001') then raise exception 'old stripe event kept'; end if;
  if not exists (select 1 from public.stripe_events where event_id = 'evt_new0001') then raise exception 'recent stripe event deleted'; end if;

  if (r->>'bookings_anonymised')::int < 1 or (r->>'reports')::int <> 2 or (r->>'push_tokens')::int <> 1
     or (r->>'stripe_events')::int <> 1 or (r->>'more')::boolean then
    raise exception 'unexpected result %', r;
  end if;
  if not exists (select 1 from public.audit_log where action = 'retention_purge' and details = r) then
    raise exception 'purge not written to audit log';
  end if;
end $$;

-- A second run finds nothing more and leaves no extra audit entry.
set local role service_role;
do $$
declare r jsonb := public.purge_expired_data();
begin
  if (r->>'bookings_anonymised')::int + (r->>'notifications')::int + (r->>'reports')::int + (r->>'push_tokens')::int
     + (r->>'profile_view_events')::int + (r->>'stripe_events')::int > 0 then
    raise exception 'second run still purged %', r;
  end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.audit_log where action = 'retention_purge') <> 1 then raise exception 'empty run was logged'; end if;
end $$;

-- Batches: with a batch of 1 the run reports that more is left.
do $$
begin
  insert into public.notifications (user_id, type, title, created_at)
  select 'c0000000-0000-4000-8000-000000000001', 'booking_confirmed', 'gammal', now() - interval '2 years' from generate_series(1, 3);
end $$;
set local role service_role;
do $$
declare r jsonb := public.purge_expired_data(1);
begin
  if (r->>'notifications')::int <> 1 or not (r->>'more')::boolean then raise exception 'batching: %', r; end if;
end $$;
reset role;
rollback;

select 'retention tests passed';
