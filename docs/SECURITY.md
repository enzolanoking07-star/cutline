# Security principles

1. **No secrets in the app.** Only `EXPO_PUBLIC_SUPABASE_URL` and the anon key ever ship in the bundle. The service-role key, Stripe secret keys, webhook secrets and BankID certificates live only in Supabase Edge Function secrets or the admin server environment.
2. **Row Level Security on every table.** By default no one can do anything; policies grant the minimum. Examples: customers read only their own bookings; barbers read bookings for their own barber row; nobody can update `profiles.role` except admins via a server function.
3. **Server-side authority for bookings.** Bookings are created and moved between statuses by Postgres functions (`security definer`, with explicit checks), never by direct table writes. A GiST exclusion constraint prevents overlapping active bookings even under concurrent requests.
4. **Verified reviews.** One review per booking (`unique(booking_id)`), allowed only for `completed` bookings owned by the reviewer.
5. **Input validation** in the client (UX), repeated in database `CHECK` constraints and function argument checks (security).
6. **Uploads.** Storage buckets with per-user folder policies (`{auth.uid()}/…`), image MIME allow-list, size limit (for example 5 MB), and server-side resizing.
7. **Admin.** Separate Next.js app; admin role verified server-side on every request and action; audit log of moderation actions.
8. **BankID.** Only through an authorised provider (for example Signicat, Criipto or ZignSec) via an OIDC flow started and completed in an Edge Function. The app only opens the provider URL / BankID app and receives a session.
9. **Payments.** Stripe Connect (Express accounts). PaymentIntents with `application_fee_amount` (15%) are created server-side; status changes come from verified webhooks. No card data touches our servers.
10. **Accounts.** Roles are assigned server-side at sign-up (`customer`/`barber` only; admin is granted manually) and are immutable for users. Password reset responses never reveal whether an email exists. Account deletion runs in an Edge Function that verifies the caller's JWT before using the service role; booking history is kept without personal data.
11. **Git hygiene.** `.env*` is git-ignored; `.env.example` documents the variables without values.
