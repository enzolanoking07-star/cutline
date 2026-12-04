# Roadmap & status

| Phase | Scope | Status |
|---|---|---|
| 1 | Project structure, design system | ✅ Done |
| 2 | Customer screens | ✅ Done (demo data) |
| 3 | Barber screens | ✅ Done (demo data) |
| 4 | Supabase schema, RLS, `supabaseDataSource` | ✅ Done (tested on local Postgres; not yet deployed to a Supabase project) |
| 5 | Auth & roles (email + password, 6-digit email codes; profiles.role) | ✅ Done (demo accounts + Supabase Auth; delete-account Edge Function written, not yet deployed) |
| 6 | Profile & portfolio uploads (Supabase Storage) | ✅ Done (profile photo, barber avatar, cover, portfolio; tested in demo mode and on local Postgres) |
| 7 | Search & filtering (PostGIS distance, device location) | ⏳ Next (search works; fixed Stockholm location) |
| 8 | Booking (server-side RPC, exclusion constraint) | 🟡 Server functions + constraint done and tested; app flow works signed in; notifications pending |
| 9 | Verified reviews | 🟡 Display done; `submit_review` exists server-side; review UI pending |
| 10 | Admin dashboard (Next.js) | ⏳ |
| 11 | BankID + Stripe Connect preparation | ⏳ Earnings preview shows the 15% commission |
| 12 | End-to-end testing | ⏳ Unit tests exist for core rules |

## What works now (demo)

**Accounts (Phase 5):** browse as a guest; sign up as customer or barber (email + password, 6-digit verification code), sign in, forgot/reset password with a code, sign out, edit name/phone/city, delete account (typed confirmation). Booking, the Bookings tab and Profile ask guests to sign in and return them to where they were. New barbers go through onboarding (name, area, address, experience, bio); the profile starts as **pending review** and is hidden from search until an admin activates it. Admin accounts see a notice that admin work happens in the web dashboard.

**Photos (Phase 6):** customers can add/remove a profile photo; barbers manage their avatar, a 16:9 cover photo and a portfolio of up to 24 photos (add from camera or library, tap to remove). Photos are cropped, resized (640 px avatars, 1600 px covers, 1440 px portfolio) and re-encoded as JPEG on the device before upload, which also strips location metadata.

Demo accounts (password `demo1234`): `oskar.holm@example.com` (customer), `adam@example.com` (barber), `admin@example.com` (admin). The demo verification/reset code is `123456`.

**Customer:** welcome → home (search, nearby, affordable, popular, recently viewed, next appointment) → explore (text search by area/name/style, price/rating/distance/available-today filters, four sort modes) → barber profile (bio, experience, services, prices, portfolio, rating, verified reviews, today's availability) → booking (service → date → time → note → request) → bookings (upcoming/history, cancellation with 24 h policy) → profile (personal info, history, settings, account).

**Barber:** dashboard (upcoming, total bookings, monthly earnings with 15% fee preview, rating, profile views, new requests with accept/decline) → bookings (requests / upcoming / past, accept, decline, cancel) → profile management (bio, experience, specialties, location, services and prices with validation, weekly working hours, portfolio/photo upload placeholders).

## Known limitations

- Demo mode (default) keeps data and accounts in memory; everything resets when the app restarts.
- Demo photos are remote placeholder URLs. If one fails, a neutral placeholder is shown. Photos uploaded in demo mode stay in memory only.
- Portfolio photos cannot be reordered or captioned in the app yet (the database supports both).
- Location is fixed to Stockholm Central (device location comes in Phase 7).
- No social login or BankID yet (BankID in Phase 11). Barber approval is done in the admin dashboard (Phase 10); until then, activate with SQL (see `supabase/README.md`).
- The `delete-account` Edge Function has not been executed here (no Deno runtime in the build environment); its database part is tested.
- No payments. Customers "pay at appointment"; no fake payment flow exists.
