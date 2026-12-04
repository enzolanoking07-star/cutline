-- =============================================================================
-- Phase 10: admin functions are admin-only, validated and audited
-- =============================================================================
begin;
do $$
declare
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  adam  constant uuid := 'a0000000-0000-4000-8000-000000000001';
  admin constant uuid := 'e0000000-0000-4000-8000-000000000001';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  stats jsonb;
  b public.barbers;
  rv public.reviews;
  rep public.reports;
  rep_id uuid;
  n int;
  before_count int;
  item uuid;
  fn text;
begin
  -- Non-admins (customer, barber) are refused by every admin function
  foreach fn in array array[
    'select public.admin_stats()',
    'select * from public.admin_list_barbers()',
    'select * from public.admin_list_reports()',
    'select * from public.admin_list_bookings()',
    'select * from public.admin_list_users()',
    format('select public.admin_set_barber_status(%L, ''suspended'', ''x'')', adam_barber),
    format('select public.admin_set_barber_verified(%L, false)', adam_barber),
    format('select public.admin_set_review_hidden(%L, true, ''x'')', gen_random_uuid()),
    format('select public.admin_resolve_report(%L, ''resolved'')', gen_random_uuid()),
    format('select public.admin_remove_portfolio_item(%L, ''x'')', gen_random_uuid())
  ] loop
    foreach item in array array[oskar, adam] loop
      set local role authenticated;
      perform set_config('request.jwt.claims', json_build_object('sub', item, 'role', 'authenticated')::text, true);
      begin
        execute fn;
        raise exception 'non-admin ran: %', fn;
      exception when others then
        if sqlerrm <> 'forbidden' then raise exception 'unexpected error for %: %', fn, sqlerrm; end if;
      end;
      reset role;
    end loop;
  end loop;

  -- anon cannot even call them
  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  begin
    perform public.admin_stats();
    raise exception 'anon ran admin_stats';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Non-admins cannot read the audit log or write it directly
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  if (select count(*) from public.audit_log) <> 0 then raise exception 'barber sees audit log'; end if;
  begin
    insert into public.audit_log (action, target_type) values ('fake.action', 'barber');
    raise exception 'audit log writable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._audit('fake.action', 'barber', null, null);
    raise exception '_audit callable';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- ---------------------------------------------------------------- admin
  set local role authenticated;
  -- Password-only session (aal1): admin role, but no admin rights until MFA.
  perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  if public.is_admin() then raise exception 'aal1 admin must not be admin'; end if;
  if not public.has_admin_role() then raise exception 'has_admin_role should see the role'; end if;
  begin
    perform public.admin_stats();
    raise exception 'aal1 admin ran admin_stats';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  stats := public.admin_stats();
  if (stats->>'barbers_active')::int < 1 or stats->>'gmv_30d_minor' is null then raise exception 'stats: %', stats; end if;
  if (select count(*) from public.admin_list_barbers(null, 'adam')) <> 1 then raise exception 'barber search'; end if;
  if (select email from public.admin_list_barbers(null, 'adam')) <> 'adam@example.com' then raise exception 'admin should see barber email'; end if;
  if (select count(*) from public.admin_list_users('oskar')) <> 1 then raise exception 'user search'; end if;
  if (select count(*) from public.admin_list_bookings(null, 5)) <> 5 then raise exception 'bookings paging'; end if;
  begin
    perform * from public.admin_list_users(repeat('x', 101));
    raise exception 'long query accepted';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;

  -- Suspending needs a reason; notifies the barber; audited
  begin
    perform public.admin_set_barber_status(adam_barber, 'suspended', '  ');
    raise exception 'suspended without reason';
  exception when others then
    if sqlerrm <> 'reason_required' then raise; end if;
  end;
  b := public.admin_set_barber_status(adam_barber, 'suspended', 'Repeated no-shows reported');
  if b.status <> 'suspended' then raise exception 'not suspended'; end if;
  if not exists (select 1 from public.audit_log where action = 'barber.status' and target_id = adam_barber
                   and actor_id = admin and details->>'to' = 'suspended' and reason = 'Repeated no-shows reported') then
    raise exception 'suspension not audited';
  end if;
  b := public.admin_set_barber_status(adam_barber, 'active');
  b := public.admin_set_barber_verified(adam_barber, true, 'ID checked in person');
  if not b.is_verified then raise exception 'not verified'; end if;
  reset role;
  if not exists (select 1 from public.notifications where user_id = adam and type = 'barber_suspended') then raise exception 'barber not told about suspension'; end if;

  -- Cannot activate a barber without services
  insert into public.barbers (id, profile_id, display_name, area, city, address, latitude, longitude)
  values ('b0000000-0000-4000-8000-0000000000ff', admin, 'Empty Shop', 'Vasastan', 'Stockholm', 'Testgatan 1', 59.34, 18.05);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin
    perform public.admin_set_barber_status('b0000000-0000-4000-8000-0000000000ff', 'active');
    raise exception 'activated barber without services';
  exception when others then
    if sqlerrm <> 'barber_incomplete' then raise; end if;
  end;
  reset role;

  -- Hiding a review updates the public rating and needs a reason
  select * into rv from public.reviews where barber_id = adam_barber and not is_hidden order by rating limit 1;
  select rating_count into before_count from public.barbers where id = adam_barber;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin
    perform public.admin_set_review_hidden(rv.id, true, null);
    raise exception 'hid review without reason';
  exception when others then
    if sqlerrm <> 'reason_required' then raise; end if;
  end;
  rv := public.admin_set_review_hidden(rv.id, true, 'Fake review');
  reset role;
  if (select rating_count from public.barbers where id = adam_barber) <> before_count - 1 then raise exception 'rating not recomputed'; end if;
  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  if exists (select 1 from public.reviews where id = rv.id) then raise exception 'hidden review still public'; end if;
  reset role;

  -- Reports: a customer reports, the admin sees context and resolves
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  rep_id := public.report_content('barber', adam_barber, 'scam', 'Asked for payment upfront');
  perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.admin_list_reports() r where r.id = rep_id and r.target_label = 'Barber Adam Lindqvist' and r.reporter_name = 'Oskar Holm';
  if n <> 1 then raise exception 'report not listed with context'; end if;
  begin
    perform public.admin_resolve_report(rep_id, 'open');
    raise exception 'reopened via resolve';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;
  rep := public.admin_resolve_report(rep_id, 'resolved', 'Warned the barber');
  if rep.resolved_by <> admin or rep.resolved_at is null or rep.resolution_note <> 'Warned the barber' then raise exception 'resolve fields'; end if;
  if exists (select 1 from public.admin_list_reports() r where r.id = rep_id) then raise exception 'resolved report still in open queue'; end if;
  if not exists (select 1 from public.admin_list_reports('resolved') r where r.id = rep_id) then raise exception 'resolved filter'; end if;

  -- Remove a portfolio photo (audited with the image path)
  select id into item from public.barber_portfolio where barber_id = adam_barber limit 1;
  perform public.admin_remove_portfolio_item(item, 'Not the barber''s own work');
  if exists (select 1 from public.barber_portfolio where id = item) then raise exception 'portfolio item not removed'; end if;

  -- Admin reads the audit trail
  select count(*) into n from public.audit_log where actor_id = admin;
  if n < 6 then raise exception 'expected audit rows, got %', n; end if;
  reset role;
end $$;
rollback;

select 'admin tests passed';
