# Roadmap & status

| Phase | Scope | Status |
|---|---|---|
| 1 | Project structure, design system | ✅ Done |
| 2 | Customer screens | ✅ Done (demo data) |
| 3 | Barber screens | ✅ Done (demo data) |
| 4 | Supabase schema, RLS, `supabaseDataSource` | ✅ Done (tested on local Postgres; not yet deployed to a Supabase project) |
| 5 | Auth & roles (email/OTP; profiles.role) | ⏳ Next |
| 6 | Profile & portfolio uploads (Supabase Storage) | ⏳ UI ready, uploads stubbed |
| 7 | Search & filtering (PostGIS distance, device location) | 🟡 Client-side version working on demo data |
| 8 | Booking (server-side RPC, exclusion constraint) | 🟡 Server functions + constraint done and tested; app flow needs Phase 5 login |
| 9 | Verified reviews | 🟡 Display done; `submit_review` exists server-side; review UI pending |
| 10 | Admin dashboard (Next.js) | ⏳ |
| 11 | BankID + Stripe Connect preparation | ⏳ Earnings preview shows the 15% commission |
| 12 | End-to-end testing | ⏳ Unit tests exist for core rules |

## What works now (demo)

**Customer:** welcome → home (search, nearby, affordable, popular, recently viewed, next appointment) → explore (text search by area/name/style, price/rating/distance/available-today filters, four sort modes) → barber profile (bio, experience, services, prices, portfolio, rating, verified reviews, today's availability) → booking (service → date → time → note → request) → bookings (upcoming/history, cancellation with 24 h policy) → profile (personal info, history, settings, account).

**Barber:** dashboard (upcoming, total bookings, monthly earnings with 15% fee preview, rating, profile views, new requests with accept/decline) → bookings (requests / upcoming / past, accept, decline, cancel) → profile management (bio, experience, specialties, location, services and prices with validation, weekly working hours, portfolio/photo upload placeholders).

## Known limitations

- Demo mode (default) keeps data in memory and resets when the app restarts. Supabase mode is available via `EXPO_PUBLIC_DATA_SOURCE=supabase`, but writing data needs sign-in (Phase 5).
- Demo photos are remote placeholder URLs. If one fails, a neutral placeholder is shown.
- Location is fixed to Stockholm Central (device location comes in Phase 7).
- No accounts. The role is chosen on the Welcome screen.
- No payments. Customers "pay at appointment"; no fake payment flow exists.
