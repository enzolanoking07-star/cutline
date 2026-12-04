-- =============================================================================
-- Phase 9: verified reviews, barber replies, content reports
-- =============================================================================
begin;
do $$
declare
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  adam  constant uuid := 'a0000000-0000-4000-8000-000000000001';
  yusuf constant uuid := 'a0000000-0000-4000-8000-000000000002';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  done_id uuid;
  rv public.reviews;
  rep uuid;
  rep2 uuid;
  n int;
  before_count int;
begin
  delete from public.notifications;

  -- A completed booking for Oskar with Adam (yesterday)
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values (adam_barber, oskar, 'd0000001-0000-4000-8000-000000000001', 'Haircut', 35000, 45,
          date_trunc('minute', now()) - interval '26 hours', date_trunc('minute', now()) - interval '25 hours 15 minutes', 'completed')
  returning id into done_id;
  select rating_count into before_count from public.barbers where id = adam_barber;

  -- Customer reviews it
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  rv := public.submit_review(done_id, 5, '  Sharp fade, on time.  ');
  if rv.comment <> 'Sharp fade, on time.' or rv.author_name <> 'Oskar H.' then raise exception 'review content: %', row_to_json(rv); end if;
  begin
    perform public.submit_review(done_id, 4, 'again');
    raise exception 'reviewed twice';
  exception when others then
    if sqlerrm <> 'already_reviewed' then raise; end if;
  end;
  -- customer cannot reply to a review
  begin
    perform public.reply_to_review(rv.id, 'hi');
    raise exception 'customer replied';
  exception when others then
    if sqlerrm <> 'forbidden' then raise; end if;
  end;
  -- customer cannot write reviews or replies directly
  begin
    update public.reviews set reply = 'x' where id = rv.id;
    raise exception 'direct review update allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;

  if (select rating_count from public.barbers where id = adam_barber) <> before_count + 1 then raise exception 'aggregate not updated'; end if;
  if not exists (select 1 from public.notifications where user_id = adam and type = 'review_received') then raise exception 'barber not notified'; end if;

  -- Another barber cannot reply
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', yusuf, 'role', 'authenticated')::text, true);
  begin
    perform public.reply_to_review(rv.id, 'not mine');
    raise exception 'other barber replied';
  exception when others then
    if sqlerrm <> 'forbidden' then raise; end if;
  end;

  -- Owner replies -> customer notified once; editing does not notify again
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  rv := public.reply_to_review(rv.id, '  Thanks Oskar, see you next time!  ');
  if rv.reply <> 'Thanks Oskar, see you next time!' or rv.replied_at is null then raise exception 'reply not saved'; end if;
  rv := public.reply_to_review(rv.id, 'Thanks Oskar!');
  begin
    perform public.reply_to_review(rv.id, repeat('x', 501));
    raise exception 'long reply accepted';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;
  reset role;
  select count(*) into n from public.notifications where user_id = oskar and type = 'review_reply';
  if n <> 1 then raise exception 'expected 1 reply notification, got %', n; end if;

  -- Reply is public
  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  if (select reply from public.reviews where id = rv.id) <> 'Thanks Oskar!' then raise exception 'reply not public'; end if;
  reset role;

  -- Removing the reply
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  rv := public.reply_to_review(rv.id, '   ');
  if rv.reply is not null or rv.replied_at is not null then raise exception 'reply not removed'; end if;
  reset role;

  -- ---------------------------------------------------------------- reports
  -- Yusuf (another barber) reports Oskar's review on Adam's profile: allowed (visible, not own)
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', yusuf, 'role', 'authenticated')::text, true);
  rep := public.report_content('review', rv.id, 'fake', 'Looks fake');
  rep2 := public.report_content('review', rv.id, 'spam');
  if rep <> rep2 then raise exception 'duplicate open report created'; end if;
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason) values (yusuf, 'review', rv.id, 'spam');
    raise exception 'direct report insert allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.report_content('review', rv.id, 'because');
    raise exception 'free-text reason accepted';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;
  begin
    perform public.report_content('barber', 'b0000000-0000-4000-8000-000000000002', 'spam');
    raise exception 'reported own barber profile';
  exception when others then
    if sqlerrm <> 'invalid_target' then raise; end if;
  end;
  begin
    perform public.report_content('review', gen_random_uuid(), 'spam');
    raise exception 'reported missing review';
  exception when others then
    if sqlerrm <> 'invalid_target' then raise; end if;
  end;
  -- reporter sees own report, not others'
  if (select count(*) from public.reports) <> 1 then raise exception 'reporter sees % reports', (select count(*) from public.reports); end if;

  -- Oskar cannot report his own review, but can report a barber profile
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  begin
    perform public.report_content('review', rv.id, 'spam');
    raise exception 'reported own review';
  exception when others then
    if sqlerrm <> 'invalid_target' then raise; end if;
  end;
  perform public.report_content('barber', adam_barber, 'scam', null);
  -- profile reports only between people who share a booking
  perform public.report_content('profile', adam, 'offensive', 'Rude in person');
  begin
    perform public.report_content('profile', 'e0000000-0000-4000-8000-000000000001', 'offensive');
    raise exception 'reported unrelated profile';
  exception when others then
    if sqlerrm <> 'invalid_target' then raise; end if;
  end;
  if (select count(*) from public.reports) <> 2 then raise exception 'oskar should see his 2 reports'; end if;
  reset role;

  -- Rate limit: 20 reports per 24 h
  insert into public.reports (reporter_id, target_type, target_id, reason)
  select oskar, 'barber', gen_random_uuid(), 'spam' from generate_series(1, 18);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  begin
    perform public.report_content('barber', 'b0000000-0000-4000-8000-000000000003', 'spam');
    raise exception 'rate limit not applied';
  exception when others then
    if sqlerrm <> 'rate_limited' then raise; end if;
  end;
  reset role;

  -- anon cannot report
  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  begin
    perform public.report_content('barber', adam_barber, 'spam');
    raise exception 'anon reported';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;
rollback;

select 'review tests passed';
