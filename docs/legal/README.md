# Legal texts (drafts)

| File | What it is |
| --- | --- |
| [integritetspolicy.md](integritetspolicy.md) | Privacy policy (GDPR) |
| [anvandarvillkor.md](anvandarvillkor.md) | Terms of use for customers |
| [frisorvillkor.md](frisorvillkor.md) | Terms for barbers |

The texts are written in Swedish from what the app and database actually do (checked against the code on
2026-12-04). **They are drafts, not legal advice: have a lawyer review them before launch.**

## Before publishing

1. Replace every `[PLACEHOLDER]`: company name, org. number, address, contact emails, start date, Supabase
   region, email provider, admin hosting, BankID provider, court town.
2. Decide the values in brackets, which are suggestions: minimum age (16), free cancellation window (24 h;
   the app uses `FREE_CANCELLATION_HOURS`), review window (60 days; enforced in `submit_review`)
   and the retention periods. Fees: free at launch; a later fee applies only to a barber's new customers (see `admin_billing_lines`).
3. Retention is enforced by `purge_expired_data()`, run nightly by pg_cron
   ([supabase/README.md](../../supabase/README.md#data-retention)). Its periods live in
   `retention_settings` and match section 4 of the privacy policy: change both together.
4. Sign data processing agreements with each processor named in section 5 of the privacy policy.
5. Update the texts whenever something changes, especially when card payments or BankID are switched on.

## Publishing and linking

The stores and the app need public https pages. Any static hosting works (the marketing site, Vercel,
GitHub Pages). Then set, in EAS:

```
EXPO_PUBLIC_PRIVACY_URL=https://…/integritetspolicy
EXPO_PUBLIC_TERMS_URL=https://…/anvandarvillkor
EXPO_PUBLIC_BARBER_TERMS_URL=https://…/frisorvillkor
```

The app links them at sign-up and under Profile → Om Cutline (barbers: Min profil → Konto). Only https links
are accepted. Enter the privacy policy URL in App Store Connect and Google Play Console too; Google Play also
needs a web page or email address for account deletion requests.
