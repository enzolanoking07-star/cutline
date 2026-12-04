-- =============================================================================
-- Phase 11: payment and identity tables are server-written, minimally readable
-- =============================================================================
begin;
do $$
declare
  oskar constant uuid := 'c0000000-0000-4000-8000-000000000001';
  viktor constant uuid := 'c0000000-0000-4000-8000-000000000002';
  adam  constant uuid := 'a0000000-0000-4000-8000-000000000001';
  yusuf constant uuid := 'a0000000-0000-4000-8000-000000000002';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  bk uuid;
  n int;
  hash constant text := repeat('ab', 32);
begin
  -- Service role (Edge Functions) records data
  set local role service_role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.barber_payment_accounts (barber_id, stripe_account_id) values (adam_barber, 'acct_1TestAdam');
  perform public.sync_payment_account('acct_1TestAdam', true, true, true);
  select id into bk from public.bookings where barber_id = adam_barber and customer_id = oskar limit 1;
  insert into public.payments (booking_id, stripe_payment_intent_id, amount_minor, application_fee_minor)
  values (bk, 'pi_3TestOskar', 35000, 5250);
  insert into public.stripe_events (event_id, type) values ('evt_1Test', 'payment_intent.succeeded');
  perform public.record_identity_verification(adam, 'criipto', hash);
  begin
    perform public.record_identity_verification(oskar, 'criipto', 'not-a-hash');
    raise exception 'bad hash accepted';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;
  reset role;

  if not (select card_payments_enabled from public.barbers where id = adam_barber) then raise exception 'card flag not synced'; end if;
  if (select identity_verified_at from public.barbers where id = adam_barber) is null then raise exception 'barber badge not set'; end if;
  if (select identity_verified_at from public.profiles where id = adam) is null then raise exception 'profile flag not set'; end if;

  -- Fee must be below the amount; currency fixed to SEK
  begin
    insert into public.payments (booking_id, stripe_payment_intent_id, amount_minor, application_fee_minor)
    values ((select id from public.bookings where id <> bk limit 1), 'pi_3Bad', 1000, 1000);
    raise exception 'fee >= amount accepted';
  exception when check_violation then null;
  end;

  -- Barber owner sees own account status but not the Stripe account id
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  if (select count(*) from public.barber_payment_accounts) <> 1 then raise exception 'owner cannot see account'; end if;
  begin
    perform stripe_account_id from public.barber_payment_accounts;
    raise exception 'stripe account id readable';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.payments) <> 1 then raise exception 'barber cannot see own payment'; end if;
  if not public.my_identity_verified() then raise exception 'my_identity_verified false'; end if;
  begin
    update public.profiles set identity_verified_at = now() where id = adam;
    raise exception 'identity flag client-writable';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.barbers set card_payments_enabled = true where id = adam_barber;
    raise exception 'card flag client-writable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.record_identity_verification(adam, 'x', hash);
    raise exception 'client recorded verification';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.sync_payment_account('acct_1TestAdam', true, true, true);
    raise exception 'client synced account';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.payments (booking_id, stripe_payment_intent_id, amount_minor, application_fee_minor) values (bk, 'pi_x', 100, 1);
    raise exception 'client inserted payment';
  exception when insufficient_privilege then null;
  end;

  -- Customer sees their payment; another barber and another customer do not
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  if (select count(*) from public.payments) <> 1 then raise exception 'customer cannot see own payment'; end if;
  if (select count(*) from public.barber_payment_accounts) <> 0 then raise exception 'customer sees payout account'; end if;
  if public.my_identity_verified() then raise exception 'oskar should not be verified'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', yusuf, 'role', 'authenticated')::text, true);
  if (select count(*) from public.payments) <> 0 or (select count(*) from public.barber_payment_accounts) <> 0 then raise exception 'other barber sees data'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', viktor, 'role', 'authenticated')::text, true);
  if (select count(*) from public.payments) <> 0 then raise exception 'other customer sees payment'; end if;
  if (select count(*) from public.identity_verifications) <> 0 then raise exception 'sees others verification'; end if;
  begin
    perform 1 from public.bankid_sessions;
    raise exception 'bankid sessions readable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.stripe_events;
    raise exception 'stripe events readable';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Public: badge and card flag visible, no Stripe details
  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  if not (select card_payments_enabled and identity_verified_at is not null from public.barbers where id = adam_barber) then
    raise exception 'public flags not visible';
  end if;
  reset role;

  -- Stale BankID states are purged
  insert into public.bankid_sessions (state, user_id, nonce, code_verifier, created_at)
  values (repeat('s', 43), oskar, repeat('n', 43), repeat('v', 43), now() - interval '11 minutes');
  set local role service_role;
  n := public.purge_bankid_sessions();
  reset role;
  if n <> 1 then raise exception 'purge removed %', n; end if;
end $$;
rollback;

select 'payment and identity tests passed';
