-- =============================================================================
-- Phase 8: notifications from booking/review changes, push tokens, scheduled jobs
-- =============================================================================
create schema if not exists test_helpers;
grant usage on schema test_helpers to authenticated, anon;
create or replace function test_helpers.adam_day() returns date language sql stable as $f$
  select d::date from generate_series(current_date + 15, current_date + 25, interval '1 day') d
   where extract(dow from d) between 1 and 6 order by d limit 1;
$f$;
create or replace function test_helpers.local(d date, t time) returns timestamptz language sql stable as $f$
  select (d + t) at time zone 'Europe/Stockholm';
$f$;
grant execute on function test_helpers.adam_day(), test_helpers.local(date, time) to authenticated;

begin;
do $$
declare
  day date := test_helpers.adam_day();
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  adam constant uuid := 'a0000000-0000-4000-8000-000000000001';
  b public.bookings;
  n int;
  t text;
  res jsonb;
begin
  delete from public.notifications;

  -- customer requests -> barber notified
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  b := public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(day, '11:00'));
  reset role;
  select count(*), max(title) into n, t from public.notifications where user_id = adam and booking_id = b.id and type = 'booking_requested';
  if n <> 1 then raise exception 'barber not notified of request'; end if;
  if t <> 'Ny bokningsförfrågan' then raise exception 'title should be Swedish: %', t; end if;
  if (select body from public.notifications where user_id = adam and booking_id = b.id) not like 'Oskar H. · Haircut · %' then
    raise exception 'unexpected body: %', (select body from public.notifications where user_id = adam and booking_id = b.id);
  end if;

  -- barber accepts -> customer notified
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  perform public.respond_to_booking(b.id, true);
  reset role;
  if not exists (select 1 from public.notifications where user_id = oskar and booking_id = b.id and type = 'booking_confirmed') then
    raise exception 'customer not notified of confirmation';
  end if;

  -- RLS: each user sees only their own; nobody can insert or update directly
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.notifications where user_id <> oskar) then raise exception 'saw others'' notifications'; end if;
  begin
    insert into public.notifications (user_id, type, title) values (oskar, 'booking_confirmed', 'fake');
    raise exception 'direct insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.notifications set title = 'x' where user_id = oskar;
    raise exception 'direct update allowed';
  exception when insufficient_privilege then null; end;
  n := public.mark_notifications_read();
  if n < 1 or exists (select 1 from public.notifications where user_id = oskar and read_at is null) then raise exception 'mark read failed'; end if;

  -- push tokens: format checked, owned by the caller, not readable
  perform public.register_push_token('ExponentPushToken[abcdefghijklmnop]', 'ios');
  begin
    perform public.register_push_token('https://evil.example/hook', 'ios');
    raise exception 'bad token accepted';
  exception when others then if sqlerrm <> 'invalid_input' then raise; end if; end;
  begin
    perform 1 from public.push_tokens;
    raise exception 'push tokens readable';
  exception when insufficient_privilege then null; end;

  -- customer cancels -> barber notified
  perform public.cancel_booking(b.id);
  reset role;
  if not exists (select 1 from public.notifications where user_id = adam and booking_id = b.id and type = 'booking_cancelled') then
    raise exception 'barber not notified of cancellation';
  end if;
  if (select user_id from public.push_tokens where token = 'ExponentPushToken[abcdefghijklmnop]') <> oskar then raise exception 'token owner'; end if;

  -- scheduled jobs: stale pending request expires, confirmed booking tomorrow gets one reminder
  -- Free the test windows from seeded bookings so the test does not depend on the time of day.
  update public.bookings set status = 'cancelled_by_barber'
   where status in ('pending', 'confirmed')
     and ((barber_id = 'b0000000-0000-4000-8000-000000000001'
           and tstzrange(starts_at, ends_at) && tstzrange(now() - interval '3 hours', now() - interval '135 minutes'))
       or (barber_id = 'b0000000-0000-4000-8000-000000000002'
           and tstzrange(starts_at, ends_at) && tstzrange(date_trunc('minute', now()) + interval '20 hours',
                                                          date_trunc('minute', now()) + interval '20 hours 30 minutes')));
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values ('b0000000-0000-4000-8000-000000000001', oskar, 'd0000001-0000-4000-8000-000000000001', 'Haircut', 35000, 45,
          now() - interval '3 hours', now() - interval '135 minutes', 'pending')
  returning * into b;
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values ('b0000000-0000-4000-8000-000000000002', oskar, (select id from public.barber_services where barber_id = 'b0000000-0000-4000-8000-000000000002' limit 1),
          'Fade', 30000, 30, date_trunc('minute', now()) + interval '20 hours', date_trunc('minute', now()) + interval '20 hours 30 minutes', 'confirmed');
  res := public.run_scheduled_jobs();
  if (res->>'expired')::int < 1 or (res->>'reminded')::int < 1 then raise exception 'jobs: %', res; end if;
  if (select status from public.bookings where id = b.id) <> 'rejected' then raise exception 'not expired'; end if;
  if not exists (select 1 from public.notifications where user_id = oskar and booking_id = b.id and type = 'booking_expired') then raise exception 'expiry not notified'; end if;
  res := public.run_scheduled_jobs();
  if (res->>'reminded')::int <> 0 then raise exception 'reminder sent twice'; end if;

  -- review -> barber notified; barber approval -> owner notified
  update public.barbers set status = 'pending_review' where id = 'b0000000-0000-4000-8000-000000000003';
  update public.barbers set status = 'active' where id = 'b0000000-0000-4000-8000-000000000003';
  if not exists (select 1 from public.notifications where type = 'barber_approved' and barber_id = 'b0000000-0000-4000-8000-000000000003') then
    raise exception 'approval not notified';
  end if;
end $$;

-- only the service role may run scheduled jobs
set local role authenticated;
do $$
begin
  perform public.run_scheduled_jobs();
  raise exception 'authenticated could run jobs';
exception when insufficient_privilege then null; end $$;
rollback;

drop schema test_helpers cascade;
select 'notification tests passed';
