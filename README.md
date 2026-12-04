# Cutline: barber marketplace

Cutline is a mobile marketplace that connects customers with independent barbers. Customers discover, compare and book affordable haircuts. Barbers run their own profile, prices, portfolio and calendar.

> **Status:** All 12 phases are built. The app runs on **demo data and demo accounts** by default and switches to a **Supabase** backend with one setting. Card payments and BankID are prepared server-side and stay off until provider credentials are added. What is left before launch: [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md). Step-by-step setup guide in Swedish: [docs/SETUP_GUIDE_SV.md](docs/SETUP_GUIDE_SV.md). To launch as a website first (no app stores): [docs/WEBB_LANSERING_SV.md](docs/WEBB_LANSERING_SV.md). Phase status: [docs/ROADMAP.md](docs/ROADMAP.md).

## Language

The mobile app's interface is in Swedish (screens, errors, dates, prices and in-app notifications; the database writes notification titles in Swedish too). Code, comments and docs stay in English. The admin dashboard is still in English.

## Website

The same app runs as a website. `cd mobile && npm run build:web` builds it into `mobile/dist` (the exported app plus the legal pages from `docs/legal` and `robots.txt`); `mobile/vercel.json` deploys it on Vercel with Root Directory `mobile`. On Vercel, small functions in `mobile/api` serve the pages search engines read: `/barber/:id` (the app page with the profile, prices, reviews and schema.org data pre-filled), `/frisor` and `/frisor/:area` (barbers by area) and `/sitemap.xml`. They read only public data with the anon key (`mobile/web`). Set `EXPO_PUBLIC_SITE_URL` to the site's address. Push notifications are not available on the web; in-app notifications are.

## Repository layout

```
barber-marketplace/
├── mobile/      React Native + Expo (SDK 58) + Expo Router + TypeScript (iOS, Android, web preview)
├── admin/       Next.js 16 admin dashboard (moderation, approvals, audit log)
├── supabase/    Postgres migrations, RLS policies, Edge Functions, seed + database tests
├── e2e/         Playwright end-to-end tests against the web build (demo data)
└── docs/        Architecture, roadmap, security notes
```

## Run the mobile app

Requirements: Node 20+ and the **Expo Go** app on your phone (or an iOS simulator / Android emulator).

```bash
cd mobile
npm install
npx expo start          # scan the QR code with Expo Go (Android) or the Camera app (iOS)
# npx expo start --web  # quick browser preview
```

On the Welcome screen choose **Find a barber** to browse as a guest, or **Sign in**. Demo accounts (password `demo1234`): `oskar.holm@example.com` (customer), `adam@example.com` (barber), `admin@example.com` (admin). New sign-ups work too; the demo verification code is `123456`.

## Quality checks

```bash
cd mobile
npm run typecheck   # TypeScript strict
npm run lint        # ESLint (eslint-config-expo)
npm test            # unit tests: booking/ranking/earnings rules, Supabase data layer, auth & roles
```

Database tests (needs a local PostgreSQL 15+ with PostGIS): `PGHOST=localhost PGUSER=postgres ./supabase/run-local-tests.sh`

Admin dashboard: `cd admin && npm install && npm run typecheck && npm test && npm run build` (see [admin/README.md](admin/README.md)).

Edge Function helpers (needs Deno): `cd supabase/functions && deno test _shared/`

End-to-end tests (Playwright, Chromium): `cd e2e && npm install && npx playwright install chromium && npm run e2e`

All of the above run in GitHub Actions on every push and pull request (`.github/workflows/ci.yml`).

To use a real Supabase project, follow [supabase/README.md](supabase/README.md).

## Documentation

- [Architecture & technical decisions](docs/ARCHITECTURE.md)
- [Roadmap & phase status](docs/ROADMAP.md)
- [Security principles](docs/SECURITY.md)
- [Launch checklist](docs/LAUNCH_CHECKLIST.md)
