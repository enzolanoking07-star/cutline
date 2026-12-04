-- =============================================================================
-- Phase 5: sign-up trigger, session context, role protection, account deletion
-- =============================================================================

-- ---- sign-up creates a profile; 'admin' cannot be self-assigned -------------
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('f0000000-0000-4000-8000-000000000001', 'new.customer@example.com', '{"role":"customer","full_name":"Nina Ny"}'),
  ('f0000000-0000-4000-8000-000000000002', 'new.barber@example.com',   '{"role":"barber","full_name":"Bo Barber"}'),
  ('f0000000-0000-4000-8000-000000000003', 'sneaky@example.com',       '{"role":"admin","full_name":"Sneaky"}'),
  ('f0000000-0000-4000-8000-000000000004', 'nometa@example.com',       '{}');
do $$
begin
  if (select role from public.profiles where id = 'f0000000-0000-4000-8000-000000000001') <> 'customer' then raise exception 'customer role'; end if;
  if (select role from public.profiles where id = 'f0000000-0000-4000-8000-000000000002') <> 'barber' then raise exception 'barber role'; end if;
  if (select role from public.profiles where id = 'f0000000-0000-4000-8000-000000000003') <> 'customer' then raise exception 'admin self-assigned at sign-up'; end if;
  if (select role from public.profiles where id = 'f0000000-0000-4000-8000-000000000004') <> 'customer' then raise exception 'default role'; end if;
  if (select full_name from public.profiles where id = 'f0000000-0000-4000-8000-000000000001') <> 'Nina Ny' then raise exception 'full_name not copied'; end if;
end $$;

-- new barber: context shows no barber profile yet, then onboarding creates one (pending review)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
declare c record;
begin
  select * into c from public.get_my_context();
  if c.role <> 'barber' or c.barber_id is not null then raise exception 'unexpected context before onboarding: %', row_to_json(c); end if;

  insert into public.barbers (display_name, area, address, latitude, longitude) values ('Bo Barber', 'Södermalm', 'Testgatan 1', 59.31, 18.07);

  select * into c from public.get_my_context();
  if c.barber_id is null or c.barber_status <> 'pending_review' then raise exception 'onboarding failed: %', row_to_json(c); end if;

  -- a second barber profile for the same user is rejected
  begin
    insert into public.barbers (display_name) values ('Bo Again');
    raise exception 'second barber profile allowed';
  exception when unique_violation then null; end;

  -- pending barbers are not public yet
  if exists (select 1 from public.search_barbers(59.33, 18.06) s where s.barber_id = c.barber_id) then
    raise exception 'pending barber visible in search';
  end if;
end $$;

-- a customer cannot create a barber profile
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare c record;
begin
  select * into c from public.get_my_context();
  if c.role <> 'customer' or c.full_name <> 'Nina Ny' then raise exception 'customer context wrong'; end if;
  begin
    insert into public.barbers (display_name) values ('Not a barber');
    raise exception 'customer created barber profile';
  exception when insufficient_privilege then null; end;
end $$;

-- anonymous context is empty
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  perform public.get_my_context();
  raise exception 'anon could call get_my_context';
exception when insufficient_privilege then null;
end $$;
rollback;

-- ---- account deletion is service-role only -----------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  perform public.prepare_account_deletion('c0000000-0000-4000-8000-000000000002');
  raise exception 'user could run prepare_account_deletion';
exception when insufficient_privilege then null;
end $$;
rollback;

-- ---- deleting a customer keeps the barber's history ------------------------
begin;
do $$
declare
  future_before int;
  history_before int;
  n int;
begin
  select count(*) into history_before from public.bookings where customer_id = 'c0000000-0000-4000-8000-000000000001';
  perform public.prepare_account_deletion('c0000000-0000-4000-8000-000000000001');
  select count(*) into n from public.bookings
   where customer_id = 'c0000000-0000-4000-8000-000000000001' and status in ('pending', 'confirmed') and starts_at > now();
  if n <> 0 then raise exception 'future bookings not cancelled'; end if;

  delete from auth.users where id = 'c0000000-0000-4000-8000-000000000001';

  if exists (select 1 from public.profiles where id = 'c0000000-0000-4000-8000-000000000001') then raise exception 'profile not deleted'; end if;
  select count(*) into n from public.bookings where customer_id is null;
  if n < history_before then raise exception 'booking history lost (% of %)', n, history_before; end if;
end $$;
rollback;

-- ---- deleting a barber suspends the public profile, keeps history -----------
begin;
do $$
declare
  n int;
  b record;
begin
  perform public.prepare_account_deletion('a0000000-0000-4000-8000-000000000001');
  delete from auth.users where id = 'a0000000-0000-4000-8000-000000000001';

  select * into b from public.barbers where id = 'b0000000-0000-4000-8000-000000000001';
  if b.status <> 'suspended' or b.profile_id is not null or b.bio <> '' then raise exception 'barber not anonymised/suspended: %', row_to_json(b); end if;

  select count(*) into n from public.bookings
   where barber_id = 'b0000000-0000-4000-8000-000000000001' and status in ('pending', 'confirmed') and starts_at > now();
  if n <> 0 then raise exception 'barber''s future bookings still active'; end if;

  select count(*) into n from public.bookings where barber_id = 'b0000000-0000-4000-8000-000000000001' and status = 'completed';
  if n = 0 then raise exception 'barber history lost'; end if;

  select count(*) into n from public.barber_portfolio where barber_id = 'b0000000-0000-4000-8000-000000000001';
  if n <> 0 then raise exception 'portfolio not removed'; end if;

  if exists (select 1 from public.search_barbers(59.33, 18.06) s where s.barber_id = 'b0000000-0000-4000-8000-000000000001') then
    raise exception 'deleted barber still in search';
  end if;
end $$;
rollback;

select 'auth tests passed' as result;
