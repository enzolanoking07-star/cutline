-- =============================================================================
-- switch_my_role: customer <-> barber, guarded by upcoming bookings
-- =============================================================================
begin;
do $$
declare
  u constant uuid := 'f0000000-0000-4000-8000-0000000000a1';
  ub constant uuid := 'f1000000-0000-4000-8000-0000000000a1';
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  svc constant uuid := 'd0000001-0000-4000-8000-000000000001';
  bk uuid;
  st public.barber_status;
begin
  insert into auth.users (id, email, raw_user_meta_data)
  values (u, 'switcher@example.com', '{"role":"customer","full_name":"Sam Byter"}');

  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Direct role updates are still forbidden
  begin
    update public.profiles set role = 'barber' where id = u;
    raise exception 'direct role update allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.switch_my_role('admin');
    raise exception 'switched to admin';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;

  -- Customer -> barber
  if public.switch_my_role('barber') <> 'barber' then raise exception 'switch to barber'; end if;
  if (select role from public.profiles where id = u) <> 'barber' then raise exception 'role not barber'; end if;
  reset role;

  -- Set up a barber profile with a service
  insert into public.barbers (id, profile_id, display_name, address, area, city, latitude, longitude, status)
  values (ub, u, 'Sam', 'Gatan 1', 'Söder', 'Stockholm', 59.31, 18.07, 'active');
  insert into public.barber_services (id, barber_id, name, duration_minutes, price_minor)
  values ('f2000000-0000-4000-8000-0000000000a1', ub, 'Klippning', 30, 30000);
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values (ub, oskar, 'f2000000-0000-4000-8000-0000000000a1', 'Klippning', 30000, 30,
          date_trunc('minute', now()) + interval '2 days', date_trunc('minute', now()) + interval '2 days 30 minutes', 'confirmed')
  returning id into bk;

  -- Barber with an upcoming booking cannot leave
  set local role authenticated;
  begin
    perform public.switch_my_role('customer');
    raise exception 'left with upcoming booking';
  exception when others then
    if sqlerrm <> 'has_upcoming_bookings' then raise; end if;
  end;
  reset role;
  update public.bookings set status = 'cancelled_by_barber', cancelled_at = now() where id = bk;

  -- Barber -> customer hides the public profile
  set local role authenticated;
  perform public.switch_my_role('customer');
  reset role;
  select status into st from public.barbers where id = ub;
  if st <> 'suspended' or not (select left_by_owner from public.barbers where id = ub) then
    raise exception 'profile not hidden: %', st;
  end if;

  -- An admin cannot re-publish it
  perform set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-4000-8000-000000000001', 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin
    perform public.admin_set_barber_status(ub, 'active');
    raise exception 'admin re-published';
  exception when others then
    if sqlerrm <> 'owner_left' then raise; end if;
  end;

  -- Customer with an upcoming booking cannot become a barber
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values (adam_barber, u, svc, 'Haircut', 35000, 45,
          date_trunc('minute', now()) + interval '3 days', date_trunc('minute', now()) + interval '3 days 45 minutes', 'pending')
  returning id into bk;
  set local role authenticated;
  begin
    perform public.switch_my_role('barber');
    raise exception 'became barber with upcoming booking';
  exception when others then
    if sqlerrm <> 'has_upcoming_bookings' then raise; end if;
  end;
  reset role;
  update public.bookings set status = 'cancelled_by_customer', cancelled_at = now() where id = bk;

  -- Back to barber: the profile goes to review again
  set local role authenticated;
  perform public.switch_my_role('barber');
  reset role;
  select status into st from public.barbers where id = ub;
  if st <> 'pending_review' or (select left_by_owner from public.barbers where id = ub) then
    raise exception 'profile not back in review: %', st;
  end if;

  -- An admin-suspended profile stays suspended across switches
  update public.barbers set status = 'suspended' where id = ub;
  set local role authenticated;
  perform public.switch_my_role('customer');
  perform public.switch_my_role('barber');
  reset role;
  if (select status from public.barbers where id = ub) <> 'suspended' then raise exception 'escaped suspension'; end if;
end;
$$;
rollback;
select 'switch role tests passed';
