-- =============================================================================
-- Cut requests: post, answer, accept, privacy, limits, reports
-- =============================================================================
begin;
do $$
declare
  oskar  constant uuid := 'c0000000-0000-4000-8000-000000000001';
  viktor constant uuid := 'c0000000-0000-4000-8000-000000000002';
  adam   constant uuid := 'a0000000-0000-4000-8000-000000000001';
  yusuf  constant uuid := 'a0000000-0000-4000-8000-000000000002';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  day date := current_date + 20;
  req uuid;
  home_req uuid;
  offer_adam uuid;
  offer_yusuf uuid;
  bk public.bookings;
  r record;
  n int;
  reporter uuid;
begin
  -- Barbers in this test answer requests anywhere.
  update public.barbers set service_locations = array['salon', 'customer_home', 'agreed']
   where id in (adam_barber, 'b0000000-0000-4000-8000-000000000002');
  insert into storage.objects (bucket_id, name) values ('portfolio', oskar || '/want-1.jpg');

  -- Customer posts.
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.cut_requests;
    raise exception 'customer read cut_requests directly';
  exception when insufficient_privilege then null;
  end;
  req := public.create_cut_request(oskar || '/want-1.jpg', 25000, day, 'Södermalm', 'Stockholm');
  home_req := public.create_cut_request(null, 20000, day, 'Hornstull', 'Stockholm', 'customer_home', 'men', 'Skin fade', 'Ringvägen 1');
  begin
    perform public.create_cut_request(null, 20000, day, 'Hornstull', 'Stockholm', 'customer_home', 'men', null, ' ');
    raise exception 'home request without address';
  exception when others then if sqlerrm <> 'address_required' then raise; end if; end;
  begin
    perform public.create_cut_request(null, 1000, day, 'Hornstull', 'Stockholm');
    raise exception 'tiny budget accepted';
  exception when others then if sqlerrm <> 'invalid_budget' then raise; end if; end;
  begin
    perform public.create_cut_request(null, 20000, current_date - 1, 'Hornstull', 'Stockholm');
    raise exception 'past date accepted';
  exception when others then if sqlerrm <> 'invalid_date' then raise; end if; end;
  begin
    perform public.create_cut_request(viktor || '/x.jpg', 20000, day, 'Hornstull', 'Stockholm');
    raise exception 'foreign image accepted';
  exception when others then if sqlerrm <> 'invalid_image' then raise; end if; end;
  perform public.create_cut_request(null, 20000, day, 'Kungsholmen', 'Stockholm');
  begin
    perform public.create_cut_request(null, 20000, day, 'Kungsholmen', 'Stockholm');
    raise exception 'fourth open request accepted';
  exception when others then if sqlerrm <> 'too_many_open_requests' then raise; end if; end;
  begin
    perform * from public.list_open_cut_requests();
    raise exception 'customer listed requests';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
  reset role;

  -- Barber sees the area, never the address, and answers.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.list_open_cut_requests();
  if n <> 3 then raise exception 'expected 3 open requests, got %', n; end if;
  select * into r from public.list_open_cut_requests() l where l.id = home_req;
  if r.area <> 'Hornstull' or r.customer_name <> 'Oskar H.' then raise exception 'unexpected listing %', row_to_json(r); end if;
  if row_to_json(r)::text like '%Ringvägen%' then raise exception 'address leaked to barber list'; end if;
  begin
    perform public.make_cut_offer(req, 'd0000001-0000-4000-8000-000000000001', ((day + 1) + time '10:00') at time zone 'Europe/Stockholm', 25000);
    raise exception 'offer on another day accepted';
  exception when others then if sqlerrm <> 'invalid_time' then raise; end if; end;
  begin
    perform public.make_cut_offer(req, 'd0000002-0000-4000-8000-000000000001', (day + time '10:00') at time zone 'Europe/Stockholm', 25000);
    raise exception 'offer with someone else''s service accepted';
  exception when others then if sqlerrm <> 'service_unavailable' then raise; end if; end;
  offer_adam := public.make_cut_offer(home_req, 'd0000001-0000-4000-8000-000000000001', (day + time '10:00') at time zone 'Europe/Stockholm', 22000, 'Jag kommer hem till dig');
  -- Answering again updates the same answer.
  if public.make_cut_offer(home_req, 'd0000001-0000-4000-8000-000000000001', (day + time '10:00') at time zone 'Europe/Stockholm', 21000) <> offer_adam then
    raise exception 'second answer made a new row';
  end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', yusuf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  offer_yusuf := public.make_cut_offer(home_req, 'd0000002-0000-4000-8000-000000000001', (day + time '13:00') at time zone 'Europe/Stockholm', 20000);
  reset role;

  -- Customer sees both answers (and a notification) and picks Adam.
  if (select count(*) from public.notifications where user_id = oskar and type = 'cut_offer') < 2 then
    raise exception 'customer not notified of answers';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', viktor, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.accept_cut_offer(offer_adam);
    raise exception 'stranger accepted an offer';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select jsonb_array_length(m.offers) into n from public.get_my_cut_requests() m where m.id = home_req;
  if n <> 2 then raise exception 'expected 2 answers, got %', n; end if;
  bk := public.accept_cut_offer(offer_adam);
  if bk.status <> 'confirmed' or bk.price_minor <> 21000 or bk.location_type <> 'customer_home' then
    raise exception 'unexpected booking %', row_to_json(bk);
  end if;
  begin
    perform public.accept_cut_offer(offer_yusuf);
    raise exception 'second answer accepted';
  exception when others then if sqlerrm <> 'offer_unavailable' then raise; end if; end;
  select * into r from public.get_my_cut_requests() m where m.id = home_req;
  if r.status <> 'booked' or r.booking_id <> bk.id then raise exception 'request not booked'; end if;
  reset role;

  -- The chosen barber gets the address through the booking; the other does not.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.get_booking_place(bk.id);
  if r.address <> 'Ringvägen 1' then raise exception 'chosen barber cannot see address'; end if;
  reset role;
  if exists (select 1 from public.cut_request_addresses where request_id = home_req) then
    raise exception 'request address kept after booking';
  end if;
  if (select status from public.cut_offers where id = offer_yusuf) <> 'declined' then
    raise exception 'other answer not declined';
  end if;
  if not exists (select 1 from public.notifications where user_id = adam and type = 'cut_offer_accepted' and booking_id = bk.id) then
    raise exception 'barber not notified';
  end if;

  -- Three barbers report a request: it is hidden.
  foreach reporter in array array['a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003']::uuid[] loop
    perform set_config('request.jwt.claims', json_build_object('sub', reporter, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.report_content('cut_request', req, 'inappropriate_photo');
    reset role;
  end loop;
  if (select status from public.cut_requests where id = req) <> 'removed' then
    raise exception 'reported request still visible';
  end if;

  -- Customer cancels the remaining one.
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select m.id into req from public.get_my_cut_requests() m where m.area = 'Kungsholmen';
  perform public.cancel_cut_request(req);
  reset role;
  if (select status from public.cut_requests where id = req) <> 'cancelled' then
    raise exception 'cancel failed';
  end if;
end;
$$;
rollback;
