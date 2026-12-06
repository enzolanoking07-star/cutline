-- =============================================================================
-- Row Level Security & column privilege tests. Each block runs as a specific
-- API role/user inside a transaction that is rolled back.
-- IDs come from seed.sql.
--   Oskar (customer)  c0000000-0000-4000-8000-000000000001
--   Viktor (customer) c0000000-0000-4000-8000-000000000002
--   Adam (barber)     profile a…01 / barber b…01
--   Yusuf (barber)    profile a…02 / barber b…02
-- =============================================================================

-- ---- anon -------------------------------------------------------------------
begin;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.barbers;
  if n <> 8 then raise exception 'anon should see 8 active barbers, saw %', n; end if;
  select count(*) into n from public.barber_services;
  if n = 0 then raise exception 'anon should see services'; end if;
  select count(*) into n from public.reviews;
  if n = 0 then raise exception 'anon should see public reviews'; end if;

  begin
    perform 1 from public.profiles limit 1;
    raise exception 'anon must not read profiles';
  exception when insufficient_privilege then null; end;

  begin
    perform 1 from public.bookings limit 1;
    raise exception 'anon must not read bookings';
  exception when insufficient_privilege then null; end;

  begin
    perform public.create_booking('d0000001-0000-4000-8000-000000000001', now() + interval '10 days');
    raise exception 'anon must not create bookings';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

-- ---- suspended / pending barbers are hidden from the public ----------------
begin;
update public.barbers set status = 'suspended' where id = 'b0000000-0000-4000-8000-000000000008';
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  if exists (select 1 from public.barbers where id = 'b0000000-0000-4000-8000-000000000008') then
    raise exception 'suspended barber visible to anon';
  end if;
  if exists (select 1 from public.barber_services where barber_id = 'b0000000-0000-4000-8000-000000000008') then
    raise exception 'suspended barber services visible to anon';
  end if;
end $$;
rollback;

-- ---- customer Oskar ---------------------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare n int;
begin
  -- sees only own profile
  select count(*) into n from public.profiles;
  if n <> 1 then raise exception 'customer should see only own profile, saw %', n; end if;

  -- sees only own bookings
  select count(*) into n from public.bookings where customer_id <> auth.uid();
  if n <> 0 then raise exception 'customer can see % bookings of others', n; end if;
  select count(*) into n from public.bookings;
  if n < 5 then raise exception 'customer should see own 5 bookings, saw %', n; end if;

  -- can update own name, cannot change role (no column privilege)
  update public.profiles set full_name = 'Oskar H' where id = auth.uid();
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    raise exception 'customer changed own role';
  exception when insufficient_privilege then null; end;

  -- cannot update other people's profiles (RLS filters them out)
  update public.profiles set full_name = 'hacked' where id = 'c0000000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'customer updated another profile'; end if;

  -- cannot write bookings directly
  begin
    update public.bookings set status = 'confirmed' where customer_id = auth.uid();
    raise exception 'customer updated booking status directly';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at)
    values ('b0000000-0000-4000-8000-000000000001', auth.uid(), 'd0000001-0000-4000-8000-000000000001', 'x', 1, 1, now(), now() + interval '1 hour');
    raise exception 'customer inserted booking directly';
  exception when insufficient_privilege then null; end;

  -- cannot become a barber by inserting a barber row
  begin
    insert into public.barbers (display_name) values ('Fake barber');
    raise exception 'customer created a barber profile';
  exception when insufficient_privilege then null; end;

  -- cannot edit a barber's services
  update public.barber_services set price_minor = 5000 where barber_id = 'b0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'customer edited barber services'; end if;

  -- cannot write reviews directly
  begin
    insert into public.reviews (booking_id, barber_id, customer_id, rating) values (gen_random_uuid(), 'b0000000-0000-4000-8000-000000000001', auth.uid(), 5);
    raise exception 'customer inserted review directly';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

-- ---- barber Adam ------------------------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare n int;
begin
  -- sees bookings for his barber only
  select count(*) into n from public.bookings where barber_id <> 'b0000000-0000-4000-8000-000000000001';
  if n <> 0 then raise exception 'barber sees % bookings of other barbers', n; end if;

  -- can read names of his own customers, not of others
  if not exists (select 1 from public.profiles where id = 'c0000000-0000-4000-8000-000000000002') then
    raise exception 'barber cannot see own customer name';
  end if;

  -- can edit own profile & services, not ratings or verification
  update public.barbers set bio = 'Updated bio' where id = 'b0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'barber could not update own bio'; end if;
  begin
    update public.barbers set rating_average = 5, rating_count = 999 where id = 'b0000000-0000-4000-8000-000000000001';
    raise exception 'barber changed own rating';
  exception when insufficient_privilege then null; end;
  begin
    update public.barbers set is_verified = true, status = 'active' where id = 'b0000000-0000-4000-8000-000000000001';
    raise exception 'barber changed verification/status';
  exception when insufficient_privilege then null; end;

  -- cannot touch another barber
  update public.barbers set bio = 'hacked' where id = 'b0000000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'barber edited another barber'; end if;
  begin
    insert into public.barber_services (barber_id, name, duration_minutes, price_minor)
    values ('b0000000-0000-4000-8000-000000000002', 'Injected', 30, 10000);
    raise exception 'barber added service to another barber';
  exception when insufficient_privilege then null; end;

  -- own service: insert + validation constraints
  insert into public.barber_services (barber_id, name, duration_minutes, price_minor)
  values ('b0000000-0000-4000-8000-000000000001', 'Kids cut', 30, 20000);
  begin
    insert into public.barber_services (barber_id, name, duration_minutes, price_minor)
    values ('b0000000-0000-4000-8000-000000000001', 'Free', 30, 0);
    raise exception 'price check constraint not enforced';
  exception when check_violation then null; end;

  -- working hours: own only, start < end
  update public.availability set end_time = '19:00' where barber_id = 'b0000000-0000-4000-8000-000000000001' and weekday = 1;
  begin
    update public.availability set end_time = '08:00' where barber_id = 'b0000000-0000-4000-8000-000000000001' and weekday = 1;
    raise exception 'availability start<end not enforced';
  exception when check_violation then null; end;
  delete from public.availability where barber_id = 'b0000000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'barber deleted another barber''s hours'; end if;
end $$;
rollback;

-- ---- storage: own folder only ----------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  insert into storage.objects (bucket_id, name) values ('portfolio', 'a0000000-0000-4000-8000-000000000001/cut1.jpg');
  begin
    insert into storage.objects (bucket_id, name) values ('portfolio', 'a0000000-0000-4000-8000-000000000002/evil.jpg');
    raise exception 'uploaded into another user''s folder';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

-- ---- messages: participants only -------------------------------------------
begin;
insert into public.conversations (id, customer_id, barber_id, status)
values ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'accepted');
insert into public.messages (conversation_id, sender_id, body)
values ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Hi Adam!');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.messages) or exists (select 1 from public.conversations) then
    raise exception 'non-participant can read conversation';
  end if;
  begin
    insert into public.messages (conversation_id, body) values ('e0000000-0000-4000-8000-000000000001', 'intrusion');
    raise exception 'non-participant posted a message';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  if not exists (select 1 from public.messages) then raise exception 'barber cannot read own conversation'; end if;
  insert into public.messages (conversation_id, body) values ('e0000000-0000-4000-8000-000000000001', 'Hi! See you Saturday.');
  -- sender_id cannot be spoofed: no column privilege
  begin
    insert into public.messages (conversation_id, sender_id, body)
    values ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'spoof');
    raise exception 'sender_id spoofed';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

select 'rls tests passed' as result;
