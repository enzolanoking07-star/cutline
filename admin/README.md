# Cutline admin dashboard

Next.js 16 (App Router) web app for Cutline staff: approve and verify barbers, suspend profiles, handle reports, hide reviews, remove portfolio photos, and look up bookings and users. Every action is written to an audit log.

## Security model

- **No service-role key.** The app uses the public anon/publishable key and the signed-in admin's own session (HTTP-only cookies via `@supabase/ssr`). It never reads `SUPABASE_SERVICE_ROLE_KEY`; don't add it to this app's environment.
- **Authorised in the database.** Every admin read with joins and every admin action is a Postgres function (`admin_*`, migration `…10_admin.sql`) that calls `public.is_admin()` first and raises `forbidden` otherwise. A stolen admin page or a crafted request cannot do more than the database allows for that user.
- **Checked again on the server.** `proxy.ts` sends signed-out visitors to `/login`; every page and server action calls `requireAdmin()` (`lib/dal.ts`), which verifies the JWT (`getClaims`) and asks the database `is_admin()`. Non-admin accounts are signed out at login.
- **Audited.** Admin functions write `audit_log` in the same transaction (who, what, target, reason). Suspending a barber, hiding a review and removing a photo require a reason. Admins can read the log; nobody can edit it through the API.
- **Input validation** in server actions (UUIDs, allowed statuses, reason length), repeated in the database.
- **Headers:** `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, `noindex`. Responses are `private, no-store`.

## Run locally

```bash
cd admin
cp .env.example .env.local   # fill in the project URL and the anon / publishable key
npm install
npm run dev                  # http://localhost:3000
```

Make someone an admin (SQL editor, as the project owner; admin cannot be self-assigned):

```sql
update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@yourcompany.se');
```

Strongly recommended before launch: turn on MFA for admin accounts in Supabase Auth and use a password manager. See `docs/LAUNCH_CHECKLIST.md`.

## Checks

```bash
npm run typecheck
npm test          # validation and formatting helpers
npm run build
```

The admin database functions are tested in `supabase/tests/80_admin.sql` (non-admins refused, reasons required, audit rows written, hidden reviews leave the public rating).

## Deploy

Any Node host that runs Next.js (Vercel, Netlify, a container). Set the two `NEXT_PUBLIC_SUPABASE_*` variables, serve over HTTPS only, and consider restricting access further (IP allow-list or SSO in front of the app).
