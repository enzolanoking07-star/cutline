# Architecture

## Overview

```
 ┌──────────────┐     anon key + user JWT      ┌──────────────────────────────┐
 │ Mobile app   │ ───────────────────────────▶ │ Supabase                     │
 │ Expo / RN    │   (RLS decides access)       │  • Postgres + RLS            │
 └──────────────┘                              │  • Auth                      │
                                               │  • Storage (portfolio, avatars)
 ┌──────────────┐   server-side session +      │  • Edge Functions:           │
 │ Admin web    │   admin role check           │    bookings, Stripe, BankID  │
 │ Next.js      │ ───────────────────────────▶ │                              │
 └──────────────┘                              └──────────────────────────────┘
                                                   │            │
                                              Stripe Connect   BankID provider
                                              (Phase 11)       (Phase 11)
```

## Mobile app (`mobile/`)

| Folder | Purpose |
|---|---|
| `src/app/` | **Routes only** (Expo Router file-based routing). `(customer)` and `(barber)` are route groups with their own tab bars; `(auth)` holds sign-in, sign-up, verify and password reset. `barber-onboarding` and `admin-notice` are role-specific screens. `barber/[id]` and `book/[barberId]` are shared stack screens. |
| `src/components/ui/` | Design-system primitives: `AppText`, `Button`, `Card`, `Chip`, `SearchBar`, `TextField`, `Avatar`, `RemoteImage`, `RatingBadge`, `StatCard`, `Segmented`, `ListRow`, … |
| `src/components/barber`, `booking`, `navigation` | Domain components built from the primitives. |
| `src/theme/` | Design tokens: colours, spacing, radius, typography. Screens never hard-code colours. |
| `src/types/models.ts` | Domain types that mirror the planned database tables. |
| `src/services/` | **Data access layer.** `DataSource` interface with two implementations: `mockDataSource` (demo) and `supabase/supabaseDataSource` (real backend), selected by `EXPO_PUBLIC_DATA_SOURCE`. Screens call `api.*` only. `errors.ts` maps server error codes to user-facing messages. |
| `src/lib/` | Pure business logic: availability/slots, booking rules, fair ranking, earnings, validation, formatting. |
| `src/state/` | `Session` (signed-in user + server-resolved role/barber profile) and `AppState` (recently viewed, refetch counter). Server data is *not* cached here. |
| `src/services/auth/` | `AuthService` interface with `mockAuth` (demo accounts) and `supabaseAuth` (Supabase Auth, email codes). Selected together with the data source. |
| `src/data/` | Demo data (removed when Supabase is live). |
| `tests/` | Unit tests (Node test runner): business rules, Supabase data source against a fake client, auth and role enforcement in demo mode. |

### Key decisions

1. **Expo + Expo Router.** One codebase for iOS and Android, OTA updates via EAS, and file-based routing that maps cleanly onto role-based areas (route groups + layout guards).
2. **A swappable `DataSource`.** All I/O goes through one interface. Phase 4 adds `supabaseDataSource` with the same methods, so screens don't change. The mock already enforces the same rules the server will (slot conflicts, lead time, status transitions), so the UI is built against realistic behaviour, errors included.
3. **Business rules are pure functions in `src/lib`.** They are unit-tested and written to be ported as-is to Edge Functions / Postgres. **The client copy is only for display.** The server is always the authority, especially for bookings.
4. **Money is stored in minor units (öre)** as integers. Bookings **snapshot** service name, duration and price, so a later price change never alters an agreed booking.
5. **Fair ranking.** A Bayesian average (8 virtual reviews at the platform mean of 4.5) stops a single 5★ review from dominating, and stops new barbers being buried at 0★. "Recommended" blends rating (45%), proximity (30%) and availability (20%), plus a small time-limited boost for new barbers. Barbers with no reviews show a neutral **New** badge, never "0.0".
6. **Role guards in layouts handle navigation only.** Real authorisation is enforced by RLS and server functions. The role is read from the server (`get_my_context()`), never chosen in the app. Guests can browse; booking, bookings and profile prompt for sign-in and return the user afterwards (only in-app redirect paths are accepted). Identity for user data always comes from the session, never from a parameter.
10. **Location.** `state/Location` holds where the customer searches from: their device location (requested only when they tap "Use my current location"), a chosen area, or Stockholm Central. Coordinates are rounded to ~100 m before they are sent with a search and are never stored server-side. Search runs in Postgres (`search_barbers`, PostGIS) and is paged; the demo data source mirrors the same matching rules (`lib/search.ts`).
9. **Photos.** `lib/pickImage` picks or takes a photo, centre-crops it to the right shape, resizes it and re-encodes it as JPEG on the device (smaller uploads, no EXIF/GPS). The data layer uploads it to the user's own Storage folder and then calls a database function that attaches it, so the database never stores a URL the user typed. If attaching fails, the upload is deleted again; replaced files are cleaned up.
8. **Auth with email codes.** Email + password, verified with a 6-digit code (also used for password reset). No deep links are needed, so it works in Expo Go and on every platform. The Supabase session is persisted in AsyncStorage and refreshed while the app is in the foreground. BankID will be added as another sign-in method (Phase 11).
7. **Dark-first design system.** Near-black surfaces, white type, grey hierarchy, and one restrained champagne accent. Motion uses Reanimated (spring press feedback, staggered fade-ins).

## Database (Phase 4, implemented in `supabase/`)

All tables use `uuid` primary keys (`gen_random_uuid()`), `created_at` / `updated_at` (`timestamptz`, maintained by trigger), foreign keys with explicit `on delete` behaviour, and RLS enabled.

| Table | Notes |
|---|---|
| `profiles` | 1:1 with `auth.users`; `role` (`customer` \| `barber` \| `admin`), name, phone, avatar. Users cannot change their own role. |
| `barbers` | `profile_id` FK, display name, bio, experience, address, latitude/longitude (haversine distance; PostGIS can replace it at scale), timezone, rating aggregates (trigger-maintained), `status` (pending_review/active/suspended), `is_verified`. |
| `barber_services` | name, duration, `price_minor int check (> 0)`, `is_active` (soft delete). |
| `barber_portfolio` | Storage object path + caption + sort order. |
| `availability` | Weekly working hours (barber's timezone), replaced atomically via `set_working_hours()`. Date-specific time off: later phase. |
| `bookings` | customer, barber, service, snapshot price/duration, `tstzrange` slot, status. **An `EXCLUDE USING gist` constraint on (barber_id, slot) for active statuses makes double booking impossible at the database level.** Created only through an RPC that validates working hours and lead time. |
| `reviews` | `booking_id unique` FK, `author_name` ("Erik S.") for public display. Created only via `submit_review()`: own `completed` booking, once, within 60 days. Rating aggregates on `barbers` are maintained by trigger. |
| `conversations`, `messages` | Customer ↔ barber messaging tied to a booking. |
| `reports` | Reported users / reviews / profiles for admin moderation. |
| `notifications` | Per-user inbox (type, title, body, booking/barber link, `read_at`). Inserted only by triggers on bookings, reviews and barber status; a database webhook forwards new rows to the `send-push` Edge Function. |
| `audit_log` | Admin actions: actor, action, target, reason, details. Readable by admins only; written only by admin functions. |
| `push_tokens` | Expo push tokens per device. No client read access; registered/removed through RPCs. |
| `payments` | One per booking: Stripe PaymentIntent id, amount, 15% application fee, status (webhook-driven). No card data. |
| `barber_payment_accounts` | Barber's Stripe Express account and its charges/payouts flags (account id not client-readable). |
| `identity_verifications` | BankID result only: provider, time, keyed hash of the subject. `profiles/barbers.identity_verified_at` carry the badge. |
| `bankid_sessions`, `stripe_events` | Server-only: OIDC state/nonce/PKCE (10 min, single use) and processed webhook ids. |

## Admin dashboard (`admin/`, Phase 10)

Next.js 16 (App Router), hosted separately and never bundled into the mobile app. It uses the admin's own Supabase session (cookies via `@supabase/ssr`) and the public anon key, **not** the service-role key. All admin reads with joins and all admin actions are `security definer` database functions (`admin_*`) that check `is_admin()` and write `audit_log` in the same transaction. Pages and server actions additionally call `requireAdmin()` (verified JWT + `is_admin()`), and `proxy.ts` redirects signed-out visitors. See `admin/README.md`.
