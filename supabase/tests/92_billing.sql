-- =============================================================================
-- Billing report: only first completed visits per customer and barber, admin only
-- =============================================================================
begin;
do $$
declare
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  svc constant uuid := 'd0000001-0000-4000-8000-000000000001';
  admin_id uuid;
  first_visit timestamptz := date_trunc('month', now() - interval '400 days') + interval '3 days 10 hours';
  n int;
begin
  -- Two completed visits by the same customer in one month, plus a cancelled one
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes, starts_at, ends_at, status)
  values
    (adam_barber, oskar, svc, 'Haircut', 35000, 45, first_visit, first_visit + interval '45 minutes', 'completed'),
    (adam_barber, oskar, svc, 'Haircut', 35000, 45, first_visit + interval '7 days', first_visit + interval '7 days 45 minutes', 'completed'),
    (adam_barber, oskar, svc, 'Haircut', 35000, 45, first_visit + interval '9 days', first_visit + interval '9 days 45 minutes', 'cancelled_by_customer');

  -- Not callable by a customer
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  begin
    perform * from public.admin_billing_lines(first_visit::date);
    raise exception 'customer read billing';
  exception when others then
    if sqlerrm <> 'forbidden' then raise; end if;
  end;
  reset role;

  select id into admin_id from public.profiles where role = 'admin' limit 1;
  if admin_id is null then raise notice 'no admin in seed; skipping admin part'; return; end if;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.admin_billing_lines(first_visit::date) where barber_id = adam_barber;
  if n <> 1 then raise exception 'expected 1 new-customer visit, got %', n; end if;
  -- The next month has no new customer for that pair
  select count(*) into n from public.admin_billing_lines((first_visit + interval '1 month')::date) where barber_id = adam_barber;
  if n <> 0 then raise exception 'returning visit billed'; end if;
  begin
    perform * from public.admin_billing_lines(date '2000-01-01');
    raise exception 'bad month accepted';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;
  reset role;
end;
$$;
rollback;
select 'billing tests passed';
