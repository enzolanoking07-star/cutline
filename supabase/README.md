# Supabase backend

Database schema, security rules and server-side business logic for Cutline.

```
supabase/
├── migrations/                  Apply in order (timestamps)
│   ├── …01_schema.sql           tables, enums, constraints, indexes, updated_at triggers
│   ├── …02_security.sql         grants (per column), Row Level Security, sign-up trigger
│   ├── …03_functions.sql        bookings, slots, reviews, search, working hours (server-side rules)
│   ├── …04_storage.sql          avatar/portfolio buckets + per-user folder policies
│   ├── …05_auth.sql             get_my_context(), account deletion support
│   ├── …06_media.sql            photos only via set_my_avatar / set_barber_image / add_portfolio_photo
│   ├── …07_search.sql           PostGIS location + index, accent-insensitive search, paging
│   ├── …08_notifications.sql    notifications + push tokens, booking/review triggers, scheduled jobs
│   ├── …09_reviews.sql          barber replies to reviews, report_content() with checks and rate limit
│   ├── …10_admin.sql            audit_log + admin_* functions (is_admin() checked server-side)
│   ├── …11_payments_identity.sql  BankID verification flag, Stripe Connect accounts, payments, webhook idempotency
│   └── …12_hardening.sql        admin rights need MFA (aal2), deduplicated profile views, unreferenced-upload listing
├── functions/
│   ├── _shared/                 helpers shared by functions (+ Deno unit tests)
│   ├── delete-account/          Edge Function: verified user deletes their own account
│   ├── send-push/               Edge Function: database webhook → Expo push service
│   ├── stripe-connect-onboarding/     barber → Stripe Express onboarding link
│   ├── stripe-create-payment-intent/  customer → PaymentIntent with 15% application fee
│   ├── stripe-webhook/          signed Stripe events → payment / payout status
│   ├── stripe-refund/           database webhook: cancelled paid booking → full refund
│   ├── storage-cleanup/         scheduled: deletes photos nothing references any more
│   ├── bankid-start/            starts BankID verification (OIDC + PKCE)
│   └── bankid-callback/         verifies the ID token, stores only "verified"
├── seed.sql                     demo data (local/staging only, never production)
├── tests/
│   ├── 00_local_supabase_stub.sql   stand-in for Supabase auth/storage on plain Postgres
│   ├── 10_rls.sql                   who can read/write what
│   ├── 20_bookings.sql              booking rules, double-booking, reviews, search
│   ├── 30_auth.sql                  sign-up roles, onboarding, account deletion
│   ├── 40_media.sql                 uploads: own folder only, no external URLs, portfolio limit
│   ├── 50_search.sql                distances, accents/typos, multi-word, paging, input checks
│   ├── 60_notifications.sql         who gets notified, privacy, push tokens, reminders, expiry
│   ├── 70_reviews.sql               one review per completed booking, replies, reports
│   ├── 80_admin.sql                 admin-only functions, required reasons, audit trail
│   ├── 90_payments_identity.sql     server-only writes, who can read payments / payout status
│   ├── 95_security_audit.sql        schema-wide: RLS on every table, no privileged function open to anon
│   └── 96_hardening.sql             profile-view dedup, orphaned uploads
└── run-local-tests.sh           migrations + seed + tests on a throwaway database
```

## Set up a Supabase project

1. Create a project at supabase.com (region: **EU (Stockholm or Frankfurt)** for GDPR and latency).
2. Apply the migrations, **either**:
   - Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`, **or**
   - Dashboard → SQL Editor: run the files in `migrations/` in order.
3. Optional, **only for a development/staging project**: run `seed.sql` for demo barbers and bookings.
4. Dashboard → Project Settings → API: copy the **Project URL** and the **anon / publishable** key into `mobile/.env.local`:
   ```
   EXPO_PUBLIC_DATA_SOURCE=supabase
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon or sb_publishable_… key>
   ```
   Never put the `service_role` / `sb_secret_…` key in the app. The app refuses to start if you do.
5. Restart Expo (`npx expo start -c`).

Guests can browse (search, profiles, services, reviews, free times). Booking and the barber area need a signed-in user.

## Authentication settings (Phase 5)

Dashboard → **Authentication**:

1. **Providers → Email**: enabled, **Confirm email** on. Minimum password length 8 (the app also requires letters and numbers).
2. **Email Templates**: the app uses 6-digit codes, not links (works in Expo Go and needs no deep-link setup). In both **Confirm signup** and **Reset password**, include the code:
   ```html
   <h2>Your Cutline code</h2>
   <p>Enter this code in the app: <strong>{{ .Token }}</strong></p>
   <p>It expires in 1 hour. If you didn't request it, ignore this email.</p>
   ```
3. **SMTP**: the built-in sender is rate-limited and for testing only. Before launch, add your own SMTP (e.g. Resend, Postmark, Amazon SES) under Project Settings → Authentication → SMTP.
4. **Rate limits / CAPTCHA**: keep the defaults; consider enabling CAPTCHA (hCaptcha / Turnstile) before launch.

Roles: `handle_new_user()` creates the `profiles` row at sign-up and only accepts `customer` or `barber` from the client; anything else becomes `customer`. Admins are promoted manually:

```sql
-- run in the SQL editor; the role guard only lets service_role (or an admin) change roles
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update public.profiles set role = 'admin' where id = '<user uuid>';
commit;
```

New barber profiles start as `pending_review` and are invisible to customers. Until the admin dashboard exists (Phase 10), approve with:

```sql
update public.barbers set status = 'active' where id = '<barber uuid>';
```

## Deploy the delete-account function

Account deletion needs the service-role key, so it runs as an Edge Function, never in the app:

```bash
supabase functions deploy delete-account
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically; don't set them yourself and never commit them. The function verifies the caller's JWT, cancels their future bookings and hides a barber profile (`prepare_account_deletion`), deletes their files in Storage and then the auth user. Booking history is kept without the person's identity.

## Notifications and push (Phase 8)

Notifications are rows in `public.notifications`, written only by database triggers (booking status changes, new reviews, barber approval). Users can read and mark their own as read; nobody can insert or edit them from the app.

**1. Scheduled jobs (reminders, expiring requests).** Enable the `pg_cron` extension (Dashboard → Database → Extensions), then in the SQL editor:

```sql
select cron.schedule('cutline-jobs', '*/15 * * * *', 'select public.run_scheduled_jobs()');
```

`run_scheduled_jobs()` (callable only by `service_role` / `postgres`) releases pending requests whose start time has passed (the customer is told the request expired) and sends one reminder 2 to 24 hours before each confirmed appointment.

**2. Push delivery (optional).** Deploy the function without JWT verification (it is called by the database, authenticated with a shared secret instead):

```bash
openssl rand -hex 32                                   # make a secret, keep it out of git
supabase secrets set PUSH_WEBHOOK_SECRET=<that value>
supabase secrets set EXPO_ACCESS_TOKEN=<token>         # optional, if "enhanced push security" is on in Expo
supabase functions deploy send-push --no-verify-jwt
```

Then Dashboard → Database → Webhooks → *Create*: table `notifications`, event **Insert**, type *Supabase Edge Function* → `send-push`, method POST, add HTTP header `x-webhook-secret: <the same value>`. The function checks the secret in constant time, looks up the recipient's Expo push tokens with the service role, sends title/body only (no extra personal data), and deletes tokens Expo reports as `DeviceNotRegistered`.

**3. App side.** Push tokens are only issued to builds with an EAS project ID (`eas init` adds `extra.eas.projectId` to `app.json`) running on a real device. Without it the app shows that push is unavailable and keeps in-app notifications.

## Email notifications

`send-email` emails booking updates through Resend: new requests to the barber; confirmations, declines,
expiries, cancellations, reminders and review requests to the customer; and approval or suspension of a barber
profile. Reviews and replies stay in the app. Users switch booking emails off under Profile
(`profiles.email_notifications`); account notices are always sent. Texts come from the notification row; the
email links to `SITE_URL/notifications`.

```bash
supabase secrets set EMAIL_WEBHOOK_SECRET=$(openssl rand -hex 32)   # note the value
supabase secrets set RESEND_API_KEY=<re_…> EMAIL_FROM="Cutline <notiser@your-domain.se>" SITE_URL=https://your-domain.se
supabase functions deploy send-email --no-verify-jwt
```

Then a second Database Webhook, like the push one: table `notifications`, event **Insert**, Edge Function
`send-email`, header `x-webhook-secret: <EMAIL_WEBHOOK_SECRET>`. The sender domain must be verified in Resend.
Without `RESEND_API_KEY` the function answers `503 email_not_configured` and nothing is sent.

## Chat requests

Migration `016_chat_requests` adds the customer ↔ barber chat:

- A customer calls `request_chat(barber, message)`. It creates a `pending` conversation with the first message (at most 500 characters, 10 new requests per customer per day) and notifies the barber (`chat_request`).
- The barber calls `respond_chat_request(conversation, accept)`. `accepted` opens the chat (`chat_accepted` to the customer); `declined` refuses a request (`chat_declined`) or closes an open chat silently. The barber can reopen it later.
- RLS lets participants insert messages only while the chat is `accepted`; clients can no longer insert conversations directly.
- A new message notifies the other party (`chat_message`), once until they read the chat (`mark_conversation_read`), so push and email do not repeat for every line.
- `get_my_conversations()` returns the inbox with the other party's display name (customers appear as "Erik S.") and unread counts.
- Messages can be reported (`report_content('message', …)`); admins can read messages for moderation.

`send-email` emails `chat_request`, `chat_accepted` and `chat_message` with a button to `/chat/<id>`.

## Payments and BankID (Phase 11, prepared)

Both are **off** until you add real provider credentials. Without them the functions answer `503 …_not_configured`, and the app (flags `EXPO_PUBLIC_PAYMENTS_ENABLED` / `EXPO_PUBLIC_BANKID_ENABLED`, default `false`) shows "Coming soon". Nothing is simulated.

### Stripe Connect (Express, destination charges, 15% commission)

1. Stripe Dashboard → Connect → enable **Express** accounts for Sweden. Start in **test mode**.
2. Secrets (never in the app or git):
   ```bash
   supabase secrets set STRIPE_SECRET_KEY=sk_test_...
   supabase secrets set STRIPE_CONNECT_RETURN_URL=https://cutline.se/payouts/done      # https page that tells the barber to return to the app
   supabase secrets set STRIPE_CONNECT_REFRESH_URL=https://cutline.se/payouts/retry
   supabase functions deploy stripe-connect-onboarding
   supabase functions deploy stripe-create-payment-intent
   supabase functions deploy stripe-webhook --no-verify-jwt
   ```
3. Stripe → Developers → Webhooks → add endpoint `https://<project>.supabase.co/functions/v1/stripe-webhook`, listening to **your account and connected accounts**, events `account.updated`, `payment_intent.succeeded`, `payment_intent.processing`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`. Then `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`.
4. How money flows: the customer pays the booking price (read from the database, never from the app) to Cutline's platform account; Stripe transfers it to the barber's Express account minus `application_fee_amount` = 15% (`_shared/fees.ts`, integer öre, rounded half up). Card data goes only to Stripe. `payments.status` changes only through verified webhooks, each processed once (`stripe_events`).
5. **Refunds.** Deploy the refund function and connect it to booking updates:
   ```bash
   supabase secrets set REFUND_WEBHOOK_SECRET=$(openssl rand -hex 32)   # keep the value for the webhook header
   supabase functions deploy stripe-refund --no-verify-jwt
   ```
   Dashboard → Database → Webhooks → *Create*: table `bookings`, event **Update**, type *Supabase Edge Function* → `stripe-refund`, header `x-webhook-secret: <the same value>`. When a paid booking is cancelled (by either side) or rejected, the customer gets a **full refund**, including Cutline's fee and the transfer to the barber; an unpaid open PaymentIntent is cancelled so it cannot be paid later. Each refund uses an idempotency key per booking, so retries never refund twice. Late-cancellation fees are a business decision that is not implemented.
6. **App.** Set `EXPO_PUBLIC_PAYMENTS_ENABLED=true` and `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_…` (publishable key only). Customers then see **Pay 350 kr** on confirmed upcoming bookings at barbers whose Stripe account can take charges; Stripe's PaymentSheet collects the card (on iOS/Android; the web preview pays at the appointment). Paid bookings show "Paid by card" to both sides; cancelling one says that the payment will be refunded. Apple Pay / Google Pay are off: add a merchant id to the `@stripe/stripe-react-native` plugin in `app.json` to turn them on. Barber payout onboarding works from **My profile → Payouts**.

### BankID (through an OIDC identity provider)

Use an authorised provider such as Criipto, Signicat or ZignSec; Cutline never handles BankID certificates.

```bash
supabase secrets set BANKID_ISSUER=https://<tenant>.criipto.id
supabase secrets set BANKID_CLIENT_ID=<client id>  BANKID_CLIENT_SECRET=<client secret>
supabase secrets set BANKID_REDIRECT_URI=https://<project>.supabase.co/functions/v1/bankid-callback
supabase secrets set BANKID_APP_REDIRECT=cutline://verify
supabase secrets set BANKID_SUBJECT_PEPPER=$(openssl rand -hex 32)
supabase secrets set BANKID_ACR_VALUES=urn:grn:authn:se:bankid:same-device   # provider-specific, optional
supabase functions deploy bankid-start
supabase functions deploy bankid-callback --no-verify-jwt
```

Register the redirect URI with the provider. The flow: app → `bankid-start` (stores state, nonce and PKCE verifier server-side) → provider → BankID app → `bankid-callback` (single-use state, code exchange with client secret + PKCE, ID token signature/issuer/audience/nonce/expiry checked against the provider's JWKS) → `record_identity_verification` stores **only** the provider, time and a keyed hash of the subject → redirect to `cutline://verify`. The personal identity number and name are never stored. Add an hourly clean-up of unused login states:

```sql
select cron.schedule('cutline-bankid-purge', '7 * * * *', 'select public.purge_bankid_sessions()');
```

## Admin accounts need two-step verification

Admin rights require a session with a second factor (`aal2`): `is_admin()` is false for a password-only session, so every admin policy and `admin_*` function refuses it, whatever client is used. Turn on **Authentication → Multi-Factor → TOTP** (enabled by default on new projects). The admin dashboard walks a new admin through enrolment (QR code for an authenticator app) at first sign-in and asks for a code at every sign-in after that. To reset a lost authenticator: Dashboard → Authentication → Users → the admin → delete the factor; the next sign-in enrols again.

## Storage clean-up

Photos that nothing references any more (replaced avatars and covers, portfolio photos removed by a barber or an admin) are listed by `storage_orphans()` (files older than one day only) and deleted through the Storage API by the `storage-cleanup` function:

```bash
supabase secrets set CLEANUP_CRON_SECRET=$(openssl rand -hex 32)
supabase functions deploy storage-cleanup --no-verify-jwt
```

Schedule it nightly with `pg_cron` + `pg_net` (enable both extensions). Keep the secret in Vault rather than in the job text:

```sql
select vault.create_secret('<the same value>', 'cleanup_cron_secret');
select cron.schedule('cutline-storage-cleanup', '23 3 * * *', $$
  select net.http_post(
    url := 'https://<project>.supabase.co/functions/v1/storage-cleanup',
    headers := jsonb_build_object('x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cleanup_cron_secret'))
  );
$$);
```

## Data retention

`purge_expired_data()` (service role / `postgres` only) enforces the retention periods in the privacy policy
(`docs/legal/integritetspolicy.md`, section 4). Schedule it nightly:

```sql
select cron.schedule('cutline-retention', '41 2 * * *', 'select public.purge_expired_data()');
```

Each run handles at most 5,000 rows per table (the result says `"more": true` when rows are left; they go on
the next night) and writes a `retention_purge` entry with the counts to `audit_log`.

| Data | Rule (default) | Setting in `retention_settings` |
| --- | --- | --- |
| Bookings | 36 months after the appointment: customer link and note removed; the booking stays as anonymous history for statistics, payments and reviews | `booking_months` |
| Notifications | deleted after 12 months | `notification_months` |
| Reports | resolved or dismissed: deleted 12 months after closing; open reports are never deleted | `report_months` |
| Audit log | deleted after 24 months | `audit_log_months` |
| Push tokens | deleted after 12 months without use | `push_token_inactive_months` |
| Profile view events | deleted after 2 days (the totals stay in `barbers.profile_views`) | `profile_view_days` |
| Stripe event ids | deleted after 90 days (only used to ignore repeated webhooks) | `stripe_event_days` |

Not covered here: deleted accounts (removed at once by `delete-account`), unreferenced uploads (`storage-cleanup`),
BankID login states (`purge_bankid_sessions`), backups (the Supabase plan's retention), and payment records,
which hold no personal data once the booking is anonymised and are kept for bookkeeping (7 years).

To change a period, update the row and the privacy policy together, for example:

```sql
update public.retention_settings set booking_months = 24, updated_at = now();
```

## Profile views

`increment_profile_view()` counts a view once per signed-in viewer, barber and day; guests and barbers viewing their own profile are not counted, so the counter cannot be inflated by repeated calls.

## Run the database tests

On any machine with PostgreSQL 15+ **and PostGIS** (e.g. `apt install postgresql-16-postgis-3`; no Docker needed):

```bash
PGHOST=localhost PGUSER=postgres ./supabase/run-local-tests.sh
```

## Security model (summary)

- **Deny by default.** Default grants are revoked; each table gets explicit, often column-level, grants plus RLS policies.
- **Server-owned fields.** `profiles.role`, barber `status` / `is_verified` / rating aggregates / view counts and booking `status` cannot be written by clients.
- **Bookings only through functions.** `create_booking` validates service, working hours (in the barber's timezone), the 15-minute grid, 60-minute lead time, 90-day horizon and a cap of 5 open requests. An `EXCLUDE USING gist` constraint makes overlapping active bookings impossible even under concurrency.
- **Verified reviews.** `submit_review` accepts only the customer's own `completed` booking, once, within 60 days. Public reviews show a short name ("Erik S."); customer profiles stay private.
- **Search.** `search_barbers` uses a PostGIS `geography` column with a GiST index (`ST_DWithin` for the distance filter), validates its input, caps page size at 50, and only returns active barbers. Extensions (`postgis`, `unaccent`, `pg_trgm`) are created in the `extensions` schema, as on Supabase.
- **Roles.** The role is set server-side at sign-up (customer or barber only) and cannot be changed by the user; `get_my_context()` tells the app who is signed in.
- **Reviews & reports.** Barbers reply via `reply_to_review` (own reviews only, ≤ 500 characters; no direct writes). Reports go only through `report_content`: fixed reason list, the target must exist and be visible to the reporter (no reporting yourself, profiles only between people who share a booking), one open report per target and reporter, max 20 reports per 24 hours. Reporters see only their own reports.
- **Notifications.** Written only by `security definer` triggers; users can read and mark their own as read (`mark_notifications_read`) and nothing else. Push tokens (`push_tokens`) are not readable by any client role; the app can only register (format-checked) or remove its own token. Notification texts use short names ("Erik S.") and never phone numbers or emails.
- **Storage.** Users can only write to `<their user id>/…`; JPEG/PNG/WebP only; 2 MB (avatars) / 5 MB (portfolio). Image columns cannot be written directly: `set_my_avatar`, `set_barber_image` and `add_portfolio_photo` only accept a file that already exists in the caller's own folder (no external URLs), and the portfolio is capped at 24 photos. Stored values are Storage paths (`portfolio/<user>/<file>.jpg`) that the app turns into public URLs.
