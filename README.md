# Cutline: barber marketplace

Cutline is a mobile marketplace that connects customers with independent barbers. Customers discover, compare and book affordable haircuts. Barbers run their own profile, prices, portfolio and calendar.

> **Status:** Phases 1–4. The app runs on **demo data** by default and can be switched to a **Supabase** backend (schema, security rules and server functions are in `supabase/`). Accounts (Phase 5) and payments are not built yet. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Repository layout

```
barber-marketplace/
├── mobile/      React Native + Expo (SDK 58) + Expo Router + TypeScript (iOS, Android, web preview)
├── admin/       Next.js administrator dashboard (Phase 10, not started)
├── supabase/    Postgres migrations, RLS policies, server functions, seed + database tests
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

On the Welcome screen choose **Find a barber** (customer demo) or **I'm a barber** (barber demo). You can switch roles from the customer Profile tab.

## Quality checks

```bash
cd mobile
npm run typecheck   # TypeScript strict
npm run lint        # ESLint (eslint-config-expo)
npm test            # unit tests: booking/ranking/earnings rules + Supabase data layer
```

Database tests (needs a local PostgreSQL 15+): `PGHOST=localhost PGUSER=postgres ./supabase/run-local-tests.sh`

To use a real Supabase project, follow [supabase/README.md](supabase/README.md).

## Documentation

- [Architecture & technical decisions](docs/ARCHITECTURE.md)
- [Roadmap & phase status](docs/ROADMAP.md)
- [Security principles](docs/SECURITY.md)
