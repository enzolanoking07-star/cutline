# Supabase backend

Database schema, security rules and server-side business logic for Cutline.

```
supabase/
├── migrations/                  Apply in order (timestamps)
│   ├── …01_schema.sql           tables, enums, constraints, indexes, updated_at triggers
│   ├── …02_security.sql         grants (per column), Row Level Security, sign-up trigger
│   ├── …03_functions.sql        bookings, slots, reviews, search, working hours (server-side rules)
│   └── …04_storage.sql          avatar/portfolio buckets + per-user folder policies
├── seed.sql                     demo data (local/staging only, never production)
├── tests/
│   ├── 00_local_supabase_stub.sql   stand-in for Supabase auth/storage on plain Postgres
│   ├── 10_rls.sql                   who can read/write what
│   └── 20_bookings.sql              booking rules, double-booking, reviews, search
└── run-local-tests.sh           migrations + seed + tests on a throwaway database
```

## Set up a Supabase project

1. Create a project at supabase.com (region: **EU (Stockholm or Frankfurt)** for GDPR and latency).
2. Apply the migrations, **either**:
   - Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`, **or**
   - Dashboard → SQL Editor: run the four files in `migrations/` in order.
3. Optional, **only for a development/staging project**: run `seed.sql` for demo barbers and bookings.
4. Dashboard → Project Settings → API: copy the **Project URL** and the **anon / publishable** key into `mobile/.env.local`:
   ```
   EXPO_PUBLIC_DATA_SOURCE=supabase
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon or sb_publishable_… key>
   ```
   Never put the `service_role` / `sb_secret_…` key in the app. The app refuses to start if you do.
5. Restart Expo (`npx expo start -c`).

Without signing in (Phase 5), browsing works against Supabase: search, profiles, services, reviews and free times. Booking, cancelling and the barber screens need a signed-in user and show "Please sign in" until then.

## Run the database tests

On any machine with PostgreSQL 15+ (no Docker needed):

```bash
PGHOST=localhost PGUSER=postgres ./supabase/run-local-tests.sh
```

## Security model (summary)

- **Deny by default.** Default grants are revoked; each table gets explicit, often column-level, grants plus RLS policies.
- **Server-owned fields.** `profiles.role`, barber `status` / `is_verified` / rating aggregates / view counts and booking `status` cannot be written by clients.
- **Bookings only through functions.** `create_booking` validates service, working hours (in the barber's timezone), the 15-minute grid, 60-minute lead time, 90-day horizon and a cap of 5 open requests. An `EXCLUDE USING gist` constraint makes overlapping active bookings impossible even under concurrency.
- **Verified reviews.** `submit_review` accepts only the customer's own `completed` booking, once, within 60 days. Public reviews show a short name ("Erik S."); customer profiles stay private.
- **Storage.** Users can only write to `<their user id>/…`; images only; 2 MB (avatars) / 5 MB (portfolio).
