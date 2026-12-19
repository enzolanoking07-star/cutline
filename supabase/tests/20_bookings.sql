-- =============================================================================
-- Booking, review and search function tests (server-side business rules).
-- =============================================================================

-- A future working day for Adam (Mon–Sat) without seeded bookings.
create schema if not exists test_helpers;
grant usage on schema test_helpers to authenticated, anon;
create or replace function test_helpers.adam_day() returns date language sql stable as $$
  select d::date from generate_series(current_date + 15, current_date + 25, interval '1 day') d
   where extract(dow from d) between 1 and 6 order by d limit 1;
$$;
create or replace function test_helpers.local(d date, t time) returns timestamptz language sql stable as $$
  select (d + t) at time zone 'Europe/Stockholm';
$$;
grant execute on function test_helpers.adam_day(), test_helpers.local(date, time) to authenticated;

begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  day date := test_helpers.adam_day();
  b public.bookings;
  n int;
begin
  -- slots: 09:00 .. 17:15 for a 45 min service (09–18), every 15 min = 34
  select count(*) into n from public.get_available_slots('d0000001-0000-4000-8000-000000000001', day);
  if n <> 34 then raise exception 'expected 34 slots, got %', n; end if;

  -- happy path
  b := public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(day, '10:00'), '  Keep the top long ');
  if b.status <> 'pending' or b.price_minor <> 35000 or b.service_name <> 'Haircut' or b.note <> 'Keep the top long' then
    raise exception 'unexpected booking %', row_to_json(b);
  end if;
  if b.customer_id <> auth.uid() then raise exception 'booking not owned by caller'; end if;

  -- slot now shows as taken: 45-min slots starting 09:30, 09:45, 10:00, 10:15, 10:30 overlap 10:00–10:45
  select count(*) into n from public.get_available_slots('d0000001-0000-4000-8000-000000000001', day) s
   where not s.available and s.starts_at >= test_helpers.local(day, '09:30') and s.starts_at < test_helpers.local(day, '10:45');
  if n <> 5 then raise exception 'expected 5 blocked slots around booking, got %', n; end if;

  -- each invalid request must fail with the right machine-readable code
  begin -- exact same slot
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(day, '10:00'));
    raise exception 'double booking allowed';
  exception when others then if sqlerrm <> 'slot_unavailable' then raise; end if; end;

  begin -- overlapping, different service
    perform public.create_booking('d0000001-0000-4000-8000-000000000003', test_helpers.local(day, '10:30'));
    raise exception 'overlapping booking allowed';
  exception when others then if sqlerrm <> 'slot_unavailable' then raise; end if; end;

  begin
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', now() + interval '20 minutes');
    raise exception 'too-soon booking allowed';
  exception when others then if sqlerrm not in ('too_soon') then raise; end if; end;

  begin -- 17:30 + 45 min ends after 18:00
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(day, '17:30'));
    raise exception 'booking past closing allowed';
  exception when others then if sqlerrm <> 'outside_working_hours' then raise; end if; end;

  begin -- before opening
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(day, '07:00'));
    raise exception 'booking before opening allowed';
  exception when others then if sqlerrm <> 'outside_working_hours' then raise; end if; end;

  begin -- not on the 15-minute grid
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(day, '12:07'));
    raise exception 'off-grid booking allowed';
  exception when others then if sqlerrm <> 'invalid_time' then raise; end if; end;

  begin
    perform public.create_booking(gen_random_uuid(), test_helpers.local(day, '12:00'));
    raise exception 'unknown service allowed';
  exception when others then if sqlerrm <> 'service_unavailable' then raise; end if; end;

  begin
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', now() + interval '120 days');
    raise exception 'far-future booking allowed';
  exception when others then if sqlerrm <> 'too_far_ahead' then raise; end if; end;

  -- adjacent booking (ends exactly when the next starts) is fine
  perform public.create_booking('d0000001-0000-4000-8000-000000000003', test_helpers.local(day, '10:45'));

  -- customer cannot respond to their own request (not the barber)
  begin
    perform public.respond_to_booking(b.id, true);
    raise exception 'customer accepted own booking';
  exception when others then if sqlerrm <> 'booking_not_actionable' then raise; end if; end;

  -- customer can cancel; cancelled slot becomes free again
  b := public.cancel_booking(b.id);
  if b.status <> 'cancelled_by_customer' or b.cancelled_at is null then raise exception 'cancel failed'; end if;
  perform 1 from public.get_available_slots('d0000001-0000-4000-8000-000000000001', day) s
   where s.starts_at = test_helpers.local(day, '10:00') and s.available;
  if not found then raise exception 'cancelled slot not freed'; end if;

  -- cancelling twice is rejected
  begin
    perform public.cancel_booking(b.id);
    raise exception 'double cancel allowed';
  exception when others then if sqlerrm <> 'booking_not_actionable' then raise; end if; end;
end $$;
rollback;

-- ---- barber flow: accept / reject / cancel / cannot book self ---------------
begin;
-- Oskar requests two slots
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
create temp table req as
  select (public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(test_helpers.adam_day(), '12:00'))).id as a,
         (public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(test_helpers.adam_day(), '14:00'))).id as r;

-- Yusuf (another barber) cannot touch Adam's bookings
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.respond_to_booking((select a from req), true);
  raise exception 'other barber accepted booking';
exception when others then if sqlerrm <> 'booking_not_actionable' then raise; end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare b public.bookings;
begin
  b := public.respond_to_booking((select a from req), true);
  if b.status <> 'confirmed' or b.responded_at is null then raise exception 'accept failed'; end if;
  b := public.respond_to_booking((select r from req), false);
  if b.status <> 'rejected' then raise exception 'reject failed'; end if;

  -- cannot respond twice
  begin
    perform public.respond_to_booking((select a from req), false);
    raise exception 'responded twice';
  exception when others then if sqlerrm <> 'booking_not_actionable' then raise; end if; end;

  -- cannot mark a future booking completed
  begin
    perform public.set_booking_outcome((select a from req), 'completed');
    raise exception 'completed a future booking';
  exception when others then if sqlerrm <> 'booking_not_actionable' then raise; end if; end;

  -- barber can cancel confirmed
  b := public.cancel_booking((select a from req));
  if b.status <> 'cancelled_by_barber' then raise exception 'barber cancel failed'; end if;

  -- barber cannot book himself
  begin
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', test_helpers.local(test_helpers.adam_day(), '16:00'));
    raise exception 'barber booked himself';
  exception when others then if sqlerrm <> 'cannot_book_self' then raise; end if; end;
end $$;
rollback;

-- ---- pending-request cap ----------------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
declare i int;
begin
  for i in 0 .. 4 loop
    perform public.create_booking('d0000006-0000-4000-8000-000000000001',
                                  test_helpers.local(current_date + 20 + i, '11:00'));
  end loop;
  begin
    perform public.create_booking('d0000006-0000-4000-8000-000000000001', test_helpers.local(current_date + 30, '11:00'));
    raise exception 'pending cap not enforced';
  exception when others then if sqlerrm <> 'too_many_pending' then raise; end if; end;
end $$;
rollback;

-- ---- concurrency guarantee at the table level (bypassing the function) ------
begin;
do $$
declare s timestamptz := test_helpers.local(test_helpers.adam_day(), '15:00');
begin
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'd0000001-0000-4000-8000-000000000001', 'Haircut', 35000, 45, s, s + interval '45 minutes', 'confirmed');
  begin
    insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
    values ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'd0000001-0000-4000-8000-000000000001', 'Haircut', 35000, 45, s + interval '30 minutes', s + interval '75 minutes', 'pending');
    raise exception 'exclusion constraint did not prevent overlap';
  exception when exclusion_violation then null; end;
end $$;
rollback;

-- ---- reviews ----------------------------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  completed_id uuid;
  upcoming_id uuid;
  r public.reviews;
  before_count int;
  after_count int;
begin
  select id into completed_id from public.bookings where customer_id = auth.uid() and status = 'completed'
     and barber_id = 'b0000000-0000-4000-8000-000000000002';
  select id into upcoming_id from public.bookings where customer_id = auth.uid() and status = 'confirmed' limit 1;
  select rating_count into before_count from public.barbers where id = 'b0000000-0000-4000-8000-000000000002';

  begin
    perform public.submit_review(upcoming_id, 5, 'Not done yet');
    raise exception 'reviewed a non-completed booking';
  exception when others then if sqlerrm <> 'review_not_allowed' then raise; end if; end;

  r := public.submit_review(completed_id, 4, 'Quick and clean.');
  if r.rating <> 4 or r.customer_id <> auth.uid() then raise exception 'review not stored correctly'; end if;
  if r.author_name <> 'Oskar H.' then raise exception 'author_name should be "Oskar H.", got "%"', r.author_name; end if;

  select rating_count into after_count from public.barbers where id = 'b0000000-0000-4000-8000-000000000002';
  if after_count <> before_count + 1 then raise exception 'rating aggregate not updated (% -> %)', before_count, after_count; end if;

  begin
    perform public.submit_review(completed_id, 5, 'Again');
    raise exception 'double review allowed';
  exception when others then if sqlerrm <> 'already_reviewed' then raise; end if; end;

  begin
    perform public.submit_review(completed_id, 9, 'x');
    raise exception 'invalid rating allowed';
  exception when others then if sqlerrm not in ('already_reviewed', 'invalid_rating') then raise; end if; end;
end $$;
-- a booking id that does not exist is rejected
do $$
begin
  perform public.submit_review(gen_random_uuid(), 1, 'fake');
  raise exception 'unknown booking accepted';
exception when others then if sqlerrm <> 'review_not_allowed' then raise; end if;
end $$;
rollback;

-- another customer cannot review Oskar's booking
do $$
declare oskars_booking uuid;
begin
  select id into oskars_booking from public.bookings
   where customer_id = 'c0000000-0000-4000-8000-000000000001' and status = 'completed' limit 1;
  perform set_config('test.oskars_booking', oskars_booking::text, false);
end $$;
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.submit_review(current_setting('test.oskars_booking')::uuid, 1, 'fake review');
  raise exception 'reviewed someone else''s booking';
exception when others then if sqlerrm <> 'review_not_allowed' then raise; end if;
end $$;
rollback;

-- ---- search -----------------------------------------------------------------
begin;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  n int;
  first_id uuid;
  ranked_new uuid[];
begin
  select count(*) into n from public.search_barbers(59.3303, 18.0586);
  if n <> 8 then raise exception 'search should return 8 barbers, got %', n; end if;

  select count(*) into n from public.search_barbers(59.3303, 18.0586, p_query => 'södermalm');
  if n <> 2 then raise exception 'query södermalm should match 2, got %', n; end if;

  select count(*) into n from public.search_barbers(59.3303, 18.0586, p_query => 'FADE');
  if n < 2 then raise exception 'service/specialty search failed'; end if;

  select count(*) into n from public.search_barbers(59.3303, 18.0586, p_query => '%');
  if n <> 0 then raise exception 'wildcard characters must be literal'; end if;

  select count(*) into n from public.search_barbers(59.3303, 18.0586, p_max_price_minor => 20000);
  if n <> 6 then raise exception 'price filter: expected 6, got %', n; end if;

  -- Public coordinates are rounded to ~1 km (see 021_service_locations).
  select count(*) into n from public.search_barbers(59.3303, 18.0586, p_max_distance_km => 2.5);
  if n <> 7 then raise exception 'distance filter: expected 7, got %', n; end if;

  select barber_id into first_id from public.search_barbers(59.3303, 18.0586, p_sort => 'price_low') limit 1;
  if first_id <> 'b0000000-0000-4000-8000-000000000002' then raise exception 'price sort wrong: %', first_id; end if;

  select barber_id into first_id from public.search_barbers(59.3303, 18.0586, p_sort => 'distance') limit 1;
  if first_id <> 'b0000000-0000-4000-8000-000000000006' then raise exception 'distance sort wrong: %', first_id; end if;

  -- fairness: the barber with zero reviews is not excluded by a 4.5 rating filter
  if not exists (select 1 from public.search_barbers(59.3303, 18.0586, p_min_rating => 4.5)
                  where barber_id = 'b0000000-0000-4000-8000-000000000008') then
    raise exception 'new barber unfairly excluded by rating filter';
  end if;
end $$;
rollback;

-- ---- working hours RPC ------------------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare n int;
begin
  perform public.set_working_hours('b0000000-0000-4000-8000-000000000001',
    '[{"weekday":1,"start":"10:00","end":"16:00"},{"weekday":3,"start":"09:30","end":"18:00"}]');
  select count(*) into n from public.availability where barber_id = 'b0000000-0000-4000-8000-000000000001';
  if n <> 2 then raise exception 'expected 2 working days, got %', n; end if;

  begin
    perform public.set_working_hours('b0000000-0000-4000-8000-000000000001', '[{"weekday":1,"start":"18:00","end":"09:00"}]');
    raise exception 'inverted hours accepted';
  exception when others then if sqlerrm <> 'invalid_hours' then raise; end if; end;
  begin
    perform public.set_working_hours('b0000000-0000-4000-8000-000000000001', '[{"weekday":1,"start":"09:00","end":"10:00"},{"weekday":1,"start":"11:00","end":"12:00"}]');
    raise exception 'duplicate weekday accepted';
  exception when others then if sqlerrm <> 'invalid_hours' then raise; end if; end;
  begin
    perform public.set_working_hours('b0000000-0000-4000-8000-000000000002', '[]');
    raise exception 'changed another barber''s hours';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

drop schema test_helpers cascade;
select 'booking, review and search tests passed' as result;
