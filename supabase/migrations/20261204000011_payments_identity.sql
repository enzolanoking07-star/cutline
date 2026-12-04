-- =============================================================================
-- Cutline: Phase 11, preparation for BankID verification and Stripe Connect
-- =============================================================================
-- Nothing here moves money or verifies anyone by itself. The Edge Functions
-- (bankid-*, stripe-*) do that with real providers once their secrets are set;
-- without secrets they answer 503 "not configured" and the app keeps these
-- features hidden. No fake payments, no fake verification.
--
-- What we store (and what we deliberately do not):
--   * BankID: only THAT a user was verified, when, through which provider, and a
--     keyed hash of the provider's subject id (to spot one person verifying many
--     accounts). Never the personal identity number, name or certificates.
--   * Stripe: account / PaymentIntent ids, amounts, fee and status. Never card data.
-- All tables below are written only by the service role (Edge Functions).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Identity (BankID)
-- ---------------------------------------------------------------------------
alter table public.profiles add column identity_verified_at timestamptz;
alter table public.barbers  add column identity_verified_at timestamptz;   -- public badge

create table public.identity_verifications (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  method         text not null check (method in ('bankid')),
  provider       text not null check (char_length(provider) <= 40),
  subject_hash   text not null check (char_length(subject_hash) = 64),
  verified_at    timestamptz not null default now()
);
create index identity_verifications_subject_idx on public.identity_verifications (subject_hash);

-- Short-lived OIDC login state (state, nonce, PKCE verifier) for bankid-callback.
create table public.bankid_sessions (
  state          text primary key check (char_length(state) between 32 and 128),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  nonce          text not null check (char_length(nonce) between 32 and 128),
  code_verifier  text not null check (char_length(code_verifier) between 43 and 128),
  created_at     timestamptz not null default now(),
  used_at        timestamptz
);
create index bankid_sessions_created_idx on public.bankid_sessions (created_at);

-- ---------------------------------------------------------------------------
-- Stripe Connect (Express accounts, destination charges, 15% application fee)
-- ---------------------------------------------------------------------------
create table public.barber_payment_accounts (
  barber_id          uuid primary key references public.barbers (id) on delete cascade,
  stripe_account_id  text not null unique check (stripe_account_id ~ '^acct_[A-Za-z0-9]+$'),
  charges_enabled    boolean not null default false,
  payouts_enabled    boolean not null default false,
  details_submitted  boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- Public flag so customers can see that a barber accepts card payments.
alter table public.barbers add column card_payments_enabled boolean not null default false;

create type public.payment_status as enum
  ('requires_payment_method', 'requires_confirmation', 'requires_action', 'processing', 'succeeded', 'canceled', 'refunded');

create table public.payments (
  id                        uuid primary key default gen_random_uuid(),
  booking_id                uuid not null unique references public.bookings (id) on delete restrict,
  stripe_payment_intent_id  text not null unique check (stripe_payment_intent_id ~ '^pi_[A-Za-z0-9]+$'),
  amount_minor              integer not null check (amount_minor > 0),
  application_fee_minor     integer not null check (application_fee_minor >= 0 and application_fee_minor < amount_minor),
  currency                  text not null default 'sek' check (currency = 'sek'),
  status                    public.payment_status not null default 'requires_payment_method',
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

-- Webhook idempotency: each Stripe event is processed once.
create table public.stripe_events (
  event_id     text primary key check (event_id ~ '^evt_[A-Za-z0-9]+$'),
  type         text not null,
  received_at  timestamptz not null default now()
);

create trigger barber_payment_accounts_updated_at before update on public.barber_payment_accounts
  for each row execute function public.set_updated_at();
create trigger payments_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Access: clients read what is theirs; only the service role writes
-- ---------------------------------------------------------------------------
alter table public.identity_verifications  enable row level security;
alter table public.bankid_sessions         enable row level security;
alter table public.barber_payment_accounts enable row level security;
alter table public.payments                enable row level security;
alter table public.stripe_events           enable row level security;

revoke all on public.identity_verifications, public.bankid_sessions, public.barber_payment_accounts,
              public.payments, public.stripe_events from anon, authenticated;

grant select (barber_id, charges_enabled, payouts_enabled, details_submitted, updated_at)
  on public.barber_payment_accounts to authenticated;
create policy payment_accounts_owner on public.barber_payment_accounts for select to authenticated
  using (public.owns_barber(barber_id) or public.is_admin());

grant select (id, booking_id, amount_minor, application_fee_minor, currency, status, created_at, updated_at)
  on public.payments to authenticated;
create policy payments_parties on public.payments for select to authenticated
  using (exists (select 1 from public.bookings b
                  where b.id = payments.booking_id
                    and (b.customer_id = auth.uid() or public.owns_barber(b.barber_id)))
         or public.is_admin());

grant select (user_id, method, provider, verified_at) on public.identity_verifications to authenticated;
create policy identity_own on public.identity_verifications for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

grant select, insert, update, delete on public.identity_verifications, public.bankid_sessions,
  public.barber_payment_accounts, public.payments, public.stripe_events to service_role;

-- The verified timestamps are not client-writable: profiles/barbers updates use column grants
-- that do not include identity_verified_at or card_payments_enabled.

-- ---------------------------------------------------------------------------
-- Service-role helpers used by the Edge Functions
-- ---------------------------------------------------------------------------

/** Records a successful BankID verification (called by bankid-callback). */
create function public.record_identity_verification(p_user_id uuid, p_provider text, p_subject_hash text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_subject_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_input' using errcode = 'P0001'; end if;
  insert into public.identity_verifications (user_id, method, provider, subject_hash)
  values (p_user_id, 'bankid', left(p_provider, 40), p_subject_hash)
  on conflict (user_id) do update set provider = excluded.provider, subject_hash = excluded.subject_hash, verified_at = now();
  update public.profiles set identity_verified_at = now() where id = p_user_id;
  update public.barbers  set identity_verified_at = now() where profile_id = p_user_id;
end;
$$;

/** Applies a Stripe account.updated event. */
create function public.sync_payment_account(p_stripe_account_id text, p_charges boolean, p_payouts boolean, p_details boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare bid uuid;
begin
  update public.barber_payment_accounts
     set charges_enabled = p_charges, payouts_enabled = p_payouts, details_submitted = p_details
   where stripe_account_id = p_stripe_account_id
  returning barber_id into bid;
  if found then
    update public.barbers set card_payments_enabled = (p_charges and p_payouts) where id = bid;
  end if;
end;
$$;

/** Deletes expired BankID login states (10 minutes); called by run_scheduled_jobs. */
create function public.purge_bankid_sessions()
returns integer
language sql volatile security definer set search_path = ''
as $$
  with d as (delete from public.bankid_sessions where created_at < now() - interval '10 minutes' or used_at is not null returning 1)
  select count(*)::integer from d;
$$;

revoke execute on function public.record_identity_verification(uuid, text, text),
                           public.sync_payment_account(text, boolean, boolean, boolean),
                           public.purge_bankid_sessions()
  from public, anon, authenticated;
grant execute on function public.record_identity_verification(uuid, text, text),
                          public.sync_payment_account(text, boolean, boolean, boolean),
                          public.purge_bankid_sessions()
  to service_role;

-- Keep get_my_context informative for the app: is this user identity-verified?
create or replace function public.my_identity_verified()
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and identity_verified_at is not null); $$;
grant execute on function public.my_identity_verified() to authenticated;
