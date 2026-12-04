# Roadmap & status

| Phase | Scope | Status |
|---|---|---|
| 1 | Project structure, design system | ✅ Done |
| 2 | Customer screens | ✅ Done (demo data) |
| 3 | Barber screens | ✅ Done (demo data) |
| 4 | Supabase schema, RLS, `supabaseDataSource` | ✅ Done (tested on local Postgres; not yet deployed to a Supabase project) |
| 5 | Auth & roles (email + password, 6-digit email codes; profiles.role) | ✅ Done (demo accounts + Supabase Auth; delete-account Edge Function written, not yet deployed) |
| 6 | Profile & portfolio uploads (Supabase Storage) | ✅ Done (profile photo, barber avatar, cover, portfolio; tested in demo mode and on local Postgres) |
| 7 | Search & filtering (PostGIS distance, device location) | ✅ Done (device location or chosen area, PostGIS distances, accent-insensitive multi-word search, paging) |
| 8 | Booking lifecycle & notifications | ✅ Done (completed / no-show, in-app notifications, push via Expo, reminders and request expiry via a scheduled job) |
| 9 | Verified reviews & reports | ✅ Done (review completed bookings, barber replies, reporting reviews/profiles with rate limiting) |
| 10 | Admin dashboard (Next.js) | ✅ Done (`admin/`: barbers approval/verification/suspension, reports queue, review hiding, portfolio removal, bookings, users, audit log) |
| 11 | BankID + Stripe Connect preparation | ✅ Prepared (Edge Functions, tables and app entries; off until provider credentials are added) |
| 12 | End-to-end testing & launch readiness | ✅ Done (Playwright e2e in `e2e/`, GitHub Actions CI for all parts, schema security audit test, [launch checklist](LAUNCH_CHECKLIST.md)) |

## What works now (demo)

**Accounts (Phase 5):** browse as a guest; sign up as customer or barber (email + password, 6-digit verification code), sign in, forgot/reset password with a code, sign out, edit name/phone/city, delete account (typed confirmation). Booking, the Bookings tab and Profile ask guests to sign in and return them to where they were. New barbers go through onboarding (name, area, address, experience, bio); the profile starts as **pending review** and is hidden from search until an admin activates it. Admin accounts see a notice that admin work happens in the web dashboard.

**Photos (Phase 6):** customers can add/remove a profile photo; barbers manage their avatar, a 16:9 cover photo and a portfolio of up to 24 photos (add from camera or library, tap to remove). Photos are cropped, resized (640 px avatars, 1600 px covers, 1440 px portfolio) and re-encoded as JPEG on the device before upload, which also strips location metadata.

**Search & location (Phase 7):** "Near …" on Home and Explore opens a location picker: use the device location (asked only when you tap it; rounded to ~100 m, never stored on the server) or pick a Stockholm area. The choice is remembered. Distances, "Nearest" and the distance filter follow it. Search ignores case and accents ("sodermalm" finds Södermalm), requires every word to match, and tolerates one missing or extra letter. Explore loads results 20 at a time while scrolling and shows the total. Barbers can set their shop's map position from their phone.

**Booking lifecycle & notifications (Phase 8):** after an appointment has started, the barber marks it **Completed** or **No-show** (dashboard "How did it go?" and the Bookings tab). Every booking event notifies the other party: new request → barber; confirmed / declined / cancelled → the other side; completed → "How was your cut?" to the customer; new review → barber; profile approved or paused → barber. A bell with an unread badge sits on Home and the barber dashboard; the Notifications screen lists them, opens the related screen on tap and has "Mark all read". Unread counts refresh when the app comes to the foreground, every minute and after any change. On a phone build with an EAS project the app also registers for push notifications (asked only when the user turns them on; can be turned off in profile settings; removed on sign-out). In Supabase, a scheduled job sends reminders 2 to 24 hours before confirmed appointments and releases unanswered requests once their start time has passed.

**Reviews & reports (Phase 9):** after a completed appointment the customer gets "How was your cut?" and can leave 1 to 5 stars and an optional comment (from the notification or Bookings → History). Each booking can be reviewed once, within 60 days; the review shows as a verified booking with the customer's first name and last initial, and the booking then shows "Reviewed · 4★". Barbers see all their reviews under Dashboard → Average rating (or My profile → Reviews and replies) and can publish, edit or remove one public reply per review; the customer is notified of the first reply. Signed-in users can report a review or a barber profile (reason + optional details); barbers can report reviews on their own profile. Reports go to the admin queue (Phase 10).

**Admin dashboard (Phase 10):** a separate Next.js web app in `admin/` (see `admin/README.md`). Admins sign in with email and password; non-admin accounts are refused. Overview (customers, barbers by status, bookings, no-show rate, booked value and the 15% commission it would generate, reviews, open reports), barbers (approve pending profiles, verify, suspend or reactivate with a reason, remove portfolio photos, hide reviews), reports queue (context, number of reports on the same target, hide review, resolve or dismiss), bookings and users (read-only, with no-show and report counts) and the audit log.

**Testing & launch readiness (Phase 12):** Playwright end-to-end tests (`e2e/`) drive the web build in demo mode through the main flows: guest browsing; request → barber accepts from a notification → customer sees the confirmation; review → report → barber reply. A GitHub Actions workflow runs mobile typecheck/lint/unit tests, all database tests on PostGIS, Edge Function tests and type checks, the admin build and the e2e suite on every push. A database test checks schema-wide security rules (every table has RLS; no admin or service-only function is callable by signed-out users). "Help & support" now opens an email to the address set in `EXPO_PUBLIC_SUPPORT_EMAIL`. What remains before launch is listed in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md).

**Launch hardening (after Phase 12):** card payment in the app with Stripe's PaymentSheet (Pay button on confirmed bookings, "Paid by card" for both sides, refund notice when cancelling), automatic full refunds when a paid booking is cancelled (`stripe-refund`), two-step verification required for admin rights (enforced in the database; enrolment and code entry in the dashboard), nightly removal of unreferenced photos (`storage-cleanup`), and profile views counted once per signed-in viewer per day.

**BankID & Stripe Connect (Phase 11, prepared):** server functions for BankID verification (OIDC with PKCE through a provider such as Criipto) and Stripe Connect Express (barber onboarding, PaymentIntents with a 15% application fee, signed webhooks). They stay switched off until real credentials are added; the app then shows "Verify with BankID" (profile settings) and "Payouts" (barber profile). Verified barbers get a green shield on their public profile. In the demo these rows say "Coming soon". Customers still pay at the appointment.

Demo accounts (password `demo1234`): `oskar.holm@example.com` (customer), `adam@example.com` (barber), `admin@example.com` (admin). The demo verification/reset code is `123456`.

**Customer:** welcome → home (search, nearby, affordable, popular, recently viewed, next appointment) → explore (text search by area/name/style, price/rating/distance/available-today filters, four sort modes) → barber profile (bio, experience, services, prices, portfolio, rating, verified reviews, today's availability) → booking (service → date → time → note → request) → bookings (upcoming/history, cancellation with 24 h policy) → profile (personal info, history, settings, account).

**Barber:** dashboard (upcoming, total bookings, monthly earnings with 15% fee preview, rating, profile views, new requests with accept/decline) → bookings (requests / upcoming / past, accept, decline, cancel) → profile management (bio, experience, specialties, location, services and prices with validation, weekly working hours, portfolio/photo upload placeholders).

## Known limitations

- Demo mode (default) keeps data and accounts in memory; everything resets when the app restarts.
- Demo photos are remote placeholder URLs. If one fails, a neutral placeholder is shown. Photos uploaded in demo mode stay in memory only.
- Portfolio photos cannot be reordered or captioned in the app yet (the database supports both).
- No map view yet, and no address-to-coordinates lookup: barbers set their position from their phone or get their area's centre.
- Ranking computes each barber's next free slot per search; fine for launch volumes, to be cached when the catalogue grows.
- No social login (Apple/Google). BankID is prepared but off until a provider is configured.
- The `delete-account` Edge Function has not been executed here (no Deno runtime in the build environment); its database part is tested.
- Admin removal of a portfolio photo deletes the database row; the file stays in Storage until a cleanup job is added (it is no longer referenced anywhere).
- Push notifications need a development or store build with an EAS project ID (not Expo Go on iOS, not the web preview). In-app notifications work everywhere.
- Reminders and request expiry run only in Supabase (scheduled job); demo mode has no background jobs.
- Card payment in the app (Stripe PaymentSheet) is the remaining step before charging cards; the server side is ready.
- Card payments are built but off until Stripe keys are added; until then customers pay at the appointment. No fake payment flow exists. Apple Pay / Google Pay need a merchant id first.
- Cancelled paid bookings are always refunded in full (no late-cancellation fee).
- Profile views count signed-in viewers only (once per day each).
