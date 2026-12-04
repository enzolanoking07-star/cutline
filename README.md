# Cutline: barber marketplace

Cutline is a mobile marketplace that connects customers with independent barbers. Customers discover, compare and book affordable haircuts. Barbers run their own profile, prices, portfolio and calendar.

> **Status:** Phase 1–3 foundation. The mobile app runs with realistic **demo data** in memory. There is no backend, accounts or payments yet. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Repository layout

```
barber-marketplace/
├── mobile/      React Native + Expo (SDK 58) + Expo Router + TypeScript (iOS, Android, web preview)
├── admin/       Next.js administrator dashboard (Phase 10, not started)
├── supabase/    Postgres migrations, RLS policies, Edge Functions (Phase 4+, not started)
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
npm test            # unit tests for booking, availability, ranking and earnings rules
```

## Documentation

- [Architecture & technical decisions](docs/ARCHITECTURE.md)
- [Roadmap & phase status](docs/ROADMAP.md)
- [Security principles](docs/SECURITY.md)
