# Launch checklist

Everything in the repository is built and tested. What is left before a public launch
needs accounts, keys or decisions that only the owner can provide. Work top to bottom;
each item links to the detailed steps. A guided walkthrough of the same steps, in Swedish: [SETUP_GUIDE_SV.md](SETUP_GUIDE_SV.md).

Legend: 🔑 needs a credential or account · ⚖️ legal/business decision · 🛠 engineering task

## 1. Backend (Supabase)

- [ ] 🔑 Create the Supabase project (EU region, e.g. Stockholm/Frankfurt) and apply migrations: `supabase link && supabase db push` ([supabase/README.md](../supabase/README.md#set-up-a-supabase-project)). Do **not** run `seed.sql` in production: it creates demo accounts.
- [ ] 🔑 Create the first admin: sign up normally, then in the SQL editor (as the service role) set `profiles.role = 'admin'` for that user.
- [ ] Auth settings: email confirmation on, 6-digit OTP email templates, site URL and `cutline://` redirect, leaked-password protection, minimum password length 8 ([Authentication settings](../supabase/README.md#authentication-settings-phase-5)).
- [ ] 🔑 Custom SMTP (Resend, Postmark, SES …). The built-in mailer is rate-limited and not for production.
- [ ] Storage buckets and policies exist (created by the migrations); check the upload size limits in the dashboard match the migration.
- [ ] Enable `pg_cron` and schedule `run_scheduled_jobs()` every 15 minutes, `purge_bankid_sessions()` hourly and `purge_expired_data()` nightly ([Data retention](../supabase/README.md#data-retention)) ([Notifications and push](../supabase/README.md#notifications-and-push-phase-8)).
- [ ] Deploy Edge Functions: `delete-account`, `send-push` and `send-email` (both `--no-verify-jwt`), and the Stripe/BankID functions when those are switched on.
- [ ] Database webhooks on `notifications` INSERT → `send-push` (`PUSH_WEBHOOK_SECRET`) and → `send-email` (`EMAIL_WEBHOOK_SECRET`, plus `RESEND_API_KEY`, `EMAIL_FROM`, `SITE_URL`; [Email notifications](../supabase/README.md#email-notifications)).
- [ ] Turn on Point-in-Time Recovery or daily backups; note how to restore.
- [ ] Run the Supabase security and performance advisors; expect no RLS warnings (CI checks this too: `supabase/tests/95_security_audit.sql`).

## 2. Mobile app

- [ ] 🔑 `eas init` to get an EAS `projectId` (needed for push) and set `owner`, `ios.bundleIdentifier` and `android.package` in `mobile/app.json`.
- [ ] Production environment in EAS (`eas env:create` / `eas.json`): `EXPO_PUBLIC_DATA_SOURCE=supabase`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the anon/publishable key, **never** service_role), `EXPO_PUBLIC_SUPPORT_EMAIL`, `EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_TERMS_URL`, `EXPO_PUBLIC_BARBER_TERMS_URL`.
- [ ] 🔑 Apple Developer and Google Play accounts; APNs key and FCM credentials uploaded to Expo for push.
- [x] App icon, adaptive Android icon, splash screen and store texts in Swedish and English ([docs/store](store/README.md)), including the Play feature graphic and the privacy answers.
- [ ] Store screenshots from a production build with real barbers ([docs/store](store/README.md#screenshots-still-to-do)).
- [ ] Privacy policy, terms and support URLs entered in both consoles; reviewer accounts created in production.
- [ ] `eas build` for both platforms, test on real devices (push, camera/library permissions, location permission texts, deep links `cutline://verify`).
- [x] Location, camera and photo permission texts in Swedish and English (`mobile/locales/`).
- [ ] 🔑 Crash reporting: create a Sentry project and add `@sentry/react-native` (needs a DSN; not added yet).
- [ ] First EAS build: confirm the iOS build links Stripe with CocoaPods (`disableSPM` in `app.json`); if Stripe drops CocoaPods support, switch to Swift Package Manager with `expo-build-properties` (`useFrameworks: "dynamic"`).

## 3. Admin dashboard

- [ ] Deploy `admin/` (Vercel or similar) with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` only ([admin/README.md](../admin/README.md)).
- [ ] Check that TOTP MFA is enabled in Supabase Auth. Admin rights already require it (built: database `is_admin()` needs `aal2`; the dashboard enrols each admin at first sign-in).
- [ ] Put the dashboard on its own subdomain; optionally restrict by IP or SSO.

## 4. Payments and BankID (when ready)

The server side is built (Phase 11) and switched off. Before turning on:

- [ ] 🔑 Stripe account with Connect (Express), Swedish business details; set the Stripe secrets and webhook ([Stripe Connect](../supabase/README.md#stripe-connect-express-destination-charges-15-commission)).
- [ ] Deploy `stripe-refund` and its database webhook (cancelled paid bookings are refunded in full automatically).
- [ ] Set `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` (pk_…) in EAS. Card payment in the app is built (Stripe PaymentSheet) and appears when payments are enabled.
- [ ] Do a test-mode payment and a cancellation-refund on a real device before going live (Stripe test card 4242 4242 4242 4242).
- [ ] ⚖️ Decide whether late cancellations or no-shows should cost anything (today: full refund on any cancellation) and write it into the terms.
- [ ] 🔑 BankID through an OIDC provider (e.g. Criipto) with a production agreement; set the `BANKID_*` secrets ([BankID](../supabase/README.md#bankid-through-an-oidc-identity-provider)).
- [ ] Build with `EXPO_PUBLIC_PAYMENTS_ENABLED=true` / `EXPO_PUBLIC_BANKID_ENABLED=true` only after the functions answer without `not_configured`.

## 5. Legal and privacy (GDPR) ⚖️

- [x] Drafts of the privacy policy, customer terms and barber terms in Swedish ([docs/legal](legal/README.md)), linked from the app (Profile, sign-up) through `EXPO_PUBLIC_*_URL`.
- [ ] Fill in the placeholders, have a lawyer review the drafts, publish them on public https pages and enter the URLs in EAS and both store consoles.
- [x] Retention periods enforced by `purge_expired_data()` ([Data retention](../supabase/README.md#data-retention)).
- [ ] Data processing agreements with Supabase, Expo, Stripe, the BankID provider and the email provider.
- [ ] Record of processing; retention periods (bookings, messages, reports, audit log).
- [ ] Account deletion works in-app (built, Phase 5); document how a data export request is handled.
- [ ] Barbers are independent businesses: check F-tax status in onboarding terms; commission (15%) in the barber agreement.

## 6. Operations

- [ ] 🔑 Support inbox; set `EXPO_PUBLIC_SUPPORT_EMAIL` (the app's "Help & support" opens a mail to it).
- [ ] Moderation routine for the reports queue (who, how often, response time).
- [ ] Deploy `storage-cleanup` and schedule it nightly ([Storage clean-up](../supabase/README.md#storage-clean-up)).
- [ ] Uptime monitoring for the Edge Functions and the admin dashboard.
- [ ] CI is green on `main` (`.github/workflows/ci.yml`); protect the branch and require the checks.

## 7. Final go/no-go

- [ ] End-to-end on production builds: sign up as customer and barber, admin approves the barber, book, accept, complete, review, reply, report, delete account.
- [ ] No secrets in the repository or in app bundles (`git grep` for `service_role`, `sk_live`, `whsec_`; inspect an exported bundle).
- [ ] Rollback plan: previous app build in the stores, database backup restored in a test project at least once.
