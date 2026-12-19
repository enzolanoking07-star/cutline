-- =============================================================================
-- Service locations and private addresses
-- =============================================================================
begin;
do $$
declare
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  adam  constant uuid := 'a0000000-0000-4000-8000-000000000001';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  svc   constant uuid := 'd0000001-0000-4000-8000-000000000001';
  day date := (select d::date from generate_series(current_date + 30, current_date + 40, interval '1 day') d
                 where extract(dow from d) between 1 and 6 order by d limit 1);
  b public.bookings;
  home public.bookings;
  r record;
  n int;
begin
  -- Seeded address moved out of the public row; coordinates rounded.
  select * into r from public.barbers where id = adam_barber;
  if r.address <> '' or r.latitude <> 59.31 or r.longitude <> 18.07 then
    raise exception 'public row still exact: % % %', r.address, r.latitude, r.longitude;
  end if;
  select * into r from public.barber_locations where barber_id = adam_barber;
  if r.address <> 'Götgatan 48' or r.latitude <> 59.3125 then
    raise exception 'private location missing: %', row_to_json(r);
  end if;
  if (select service_locations from public.barbers where id = adam_barber) <> array['salon'] then
    raise exception 'default should be salon';
  end if;

  -- Nobody can read the private tables directly.
  set local role anon;
  begin
    perform * from public.barber_locations;
    raise exception 'anon read barber_locations';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Owner edits: new address is kept private, unchanged rounded coords keep exact ones.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.booking_addresses;
    raise exception 'authenticated read booking_addresses';
  exception when insufficient_privilege then null;
  end;
  update public.barbers set address = 'Götgatan 50', latitude = 59.31, longitude = 18.07,
                            service_locations = array['salon', 'customer_home', 'agreed']
   where id = adam_barber;
  select * into r from public.get_my_barber_location();
  if r.address <> 'Götgatan 50' or r.latitude <> 59.3125 then
    raise exception 'owner location wrong: %', row_to_json(r);
  end if;
  if (select address from public.barbers where id = adam_barber) <> '' then
    raise exception 'address leaked to public row';
  end if;
  begin
    update public.barbers set service_locations = array['moon'] where id = adam_barber;
    raise exception 'bad location saved';
  exception when check_violation then null;
  end;
  reset role;

  -- Customer books.
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.get_my_barber_location();
  if found then raise exception 'customer got a barber location'; end if;

  b := public.create_booking(svc, ((day + time '09:00') at time zone 'Europe/Stockholm'));
  if b.location_type <> 'salon' then raise exception 'default booking place should be salon'; end if;
  select * into r from public.get_booking_place(b.id);
  if r.address is not null then raise exception 'address shown before confirmation'; end if;

  begin
    perform public.create_booking(svc, ((day + time '11:00') at time zone 'Europe/Stockholm'), null, 'customer_home', ' ');
    raise exception 'home visit without address allowed';
  exception when others then if sqlerrm <> 'address_required' then raise; end if; end;
  begin
    perform public.create_booking(svc, ((day + time '11:00') at time zone 'Europe/Stockholm'), null, 'castle', null);
    raise exception 'unknown place allowed';
  exception when others then if sqlerrm <> 'location_unavailable' then raise; end if; end;

  home := public.create_booking(svc, ((day + time '11:00') at time zone 'Europe/Stockholm'), null, 'customer_home', ' Ringvägen 1 ');
  if home.location_type <> 'customer_home' then raise exception 'home place not saved'; end if;
  select * into r from public.get_booking_place(home.id);
  if r.address <> 'Ringvägen 1' then raise exception 'customer cannot see own address'; end if;
  reset role;

  -- Barber sees the customer's address while deciding, and confirms the salon booking.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.get_booking_place(home.id);
  if r.address <> 'Ringvägen 1' then raise exception 'barber cannot see home address'; end if;
  perform public.respond_to_booking(b.id, true);
  reset role;

  -- Now the customer sees the exact salon address.
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.get_booking_place(b.id);
  if r.address <> 'Götgatan 50' then raise exception 'confirmed booking hides address: %', row_to_json(r); end if;
  reset role;

  -- A stranger gets nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.get_booking_place(b.id);
    raise exception 'stranger read a booking place';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  reset role;

  -- Barber who only cuts at home rejects salon bookings.
  update public.barbers set service_locations = array['customer_home'] where id = adam_barber;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.create_booking(svc, ((day + time '14:00') at time zone 'Europe/Stockholm'));
    raise exception 'salon booking allowed for home-only barber';
  exception when others then if sqlerrm <> 'location_unavailable' then raise; end if; end;
  reset role;

  -- Account deletion removes the private location.
  perform public.prepare_account_deletion(adam);
  select count(*) into n from public.barber_locations where barber_id = adam_barber;
  if n <> 0 then raise exception 'location kept after deletion'; end if;
end;
$$;
rollback;
