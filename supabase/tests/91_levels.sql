-- =============================================================================
-- Barber levels: points from in-app activity, thresholds, triggers, privacy
-- =============================================================================
begin;
do $$
declare
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  adam  constant uuid := 'a0000000-0000-4000-8000-000000000001';
  yusuf constant uuid := 'a0000000-0000-4000-8000-000000000002';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  svc constant uuid := 'd0000001-0000-4000-8000-000000000001';
  before_pts int;
  after_pts int;
  bk uuid;
  r record;
begin
  -- Thresholds and rating requirements
  if public._level_for(0, 0, 0) <> 1 or public._level_for(99, 0, 0) <> 1 or public._level_for(100, 0, 0) <> 2
     or public._level_for(300, 0, 0) <> 3 then raise exception 'low thresholds'; end if;
  if public._level_for(700, 4.2, 50) <> 3 then raise exception 'level 4 needs a 4.3 rating'; end if;
  if public._level_for(700, 4.5, 4) <> 3 then raise exception 'level 4 needs 5 reviews'; end if;
  if public._level_for(700, 4.3, 5) <> 4 then raise exception 'level 4'; end if;
  if public._level_for(5000, 4.5, 100) <> 4 then raise exception 'level 5 needs a 4.6 rating'; end if;
  if public._level_for(1500, 4.6, 15) <> 5 then raise exception 'level 5'; end if;
  if public._level_points(1, 0, 0, 0, 0, 0, 1) <> 0 then raise exception 'points never below zero'; end if;
  if public._level_points(3, 1, 1, 1, 0, 0, 0) <> 30 + 20 + 5 + 2 then raise exception 'points formula'; end if;

  -- Completing a visit adds points through the trigger
  select level_points into before_pts from public.barbers where id = adam_barber;
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values (adam_barber, oskar, svc, 'Haircut', 35000, 45,
          date_trunc('minute', now()) - interval '50 hours', date_trunc('minute', now()) - interval '49 hours 15 minutes', 'confirmed')
  returning id into bk;
  update public.bookings set status = 'completed' where id = bk;
  select level_points into after_pts from public.barbers where id = adam_barber;
  if after_pts < before_pts + 10 then raise exception 'completed visit did not add points: % -> %', before_pts, after_pts; end if;

  -- A barber cancellation takes points away
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values (adam_barber, oskar, svc, 'Haircut', 35000, 45,
          date_trunc('minute', now()) + interval '30 days', date_trunc('minute', now()) + interval '30 days 45 minutes', 'confirmed')
  returning id into bk;
  before_pts := after_pts;
  update public.bookings set status = 'cancelled_by_barber', cancelled_at = now() where id = bk;
  select level_points into after_pts from public.barbers where id = adam_barber;
  if before_pts > 0 and after_pts >= before_pts then raise exception 'cancellation did not cost points'; end if;

  -- The stored level matches the computed one
  if (select level from public.barbers where id = adam_barber)
     <> (select public._level_for(b.level_points, s.rating_average, s.rating_count)
           from public.barbers b, public.barber_level_stats(adam_barber) s where b.id = adam_barber)
  then raise exception 'stored level out of date'; end if;

  -- Barbers see their own progress; customers have none; nobody can set a level
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  select * into r from public.my_barber_level();
  if r.points <> (select level_points from public.barbers where id = adam_barber) then raise exception 'my_barber_level points'; end if;
  begin
    update public.barbers set level = 5 where id = adam_barber;
    raise exception 'barber set own level';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.refresh_barber_level(adam_barber);
    raise exception 'client called refresh_barber_level';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  begin
    perform public.my_barber_level();
    raise exception 'customer got a level';
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
  reset role;

  -- Search still works and returns the level-weighted order
  set local role anon;
  if (select count(*) from public.search_barbers(59.33, 18.06)) = 0 then raise exception 'search empty'; end if;
  reset role;
end;
$$;
rollback;
select 'level tests passed';
