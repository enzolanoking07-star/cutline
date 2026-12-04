-- =============================================================================
-- Cutline: authorization
--
-- Principles
--  1. Deny by default: every table has RLS enabled and the default grants to
--     anon/authenticated are revoked, then re-granted per table and per COLUMN.
--  2. Server-maintained columns (role, rating aggregates, moderation status,
--     booking status) are not writable by clients at all; only security-definer
--     functions or the service role change them.
--  3. Bookings and reviews have no client INSERT/UPDATE grants: they go through
--     the validated functions in 20261204000003_functions.sql.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Helper predicates (security definer to avoid RLS recursion; read-only).
-- ---------------------------------------------------------------------------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create function public.owns_barber(p_barber_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.barbers where id = p_barber_id and profile_id = auth.uid());
$$;

create function public.is_public_barber(p_barber_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.barbers where id = p_barber_id and status = 'active');
$$;

/** True when the current user is a barber who has (or had) a booking with this customer. */
create function public.barber_has_customer(p_customer_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.bookings b
    join public.barbers br on br.id = b.barber_id
    where b.customer_id = p_customer_id and br.profile_id = auth.uid()
  );
$$;

create function public.is_conversation_participant(p_conversation_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    join public.barbers br on br.id = c.barber_id
    where c.id = p_conversation_id and (c.customer_id = auth.uid() or br.profile_id = auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- New auth user → profile. Role may only be 'customer' or 'barber' at sign-up;
-- 'admin' can only be granted by an existing admin / service role.
-- ---------------------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  requested text := coalesce(new.raw_user_meta_data ->> 'role', 'customer');
begin
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    case when requested = 'barber' then 'barber'::public.user_role else 'customer'::public.user_role end,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Defense in depth: even if a grant is added by mistake, role changes require admin.
create function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and coalesce(auth.role(), '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'role_change_forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_role
  before update on public.profiles
  for each row execute function public.protect_profile_role();

-- ---------------------------------------------------------------------------
-- Reset grants, then grant the minimum.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
-- The built-in EXECUTE-to-PUBLIC default is global, not per schema:
alter default privileges revoke execute on functions from public;

grant usage on schema public to anon, authenticated;

-- Public marketplace data (filtered further by RLS)
grant select on public.barbers, public.barber_services, public.barber_portfolio,
                public.availability, public.reviews
  to anon, authenticated;

-- profiles
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_url, city) on public.profiles to authenticated;

-- barbers (profile_id defaults to auth.uid(); status/verification/ratings not writable)
grant insert (display_name, bio, years_experience, specialties, address, area, city,
              latitude, longitude, timezone, avatar_url, cover_url)
  on public.barbers to authenticated;
grant update (display_name, bio, years_experience, specialties, address, area, city,
              latitude, longitude, timezone, avatar_url, cover_url)
  on public.barbers to authenticated;

-- services (no delete: soft-delete via is_active keeps booking history intact)
grant insert (barber_id, name, description, duration_minutes, price_minor, is_active, sort_order)
  on public.barber_services to authenticated;
grant update (name, description, duration_minutes, price_minor, is_active, sort_order)
  on public.barber_services to authenticated;

-- portfolio
grant insert (barber_id, image_url, caption, sort_order) on public.barber_portfolio to authenticated;
grant update (caption, sort_order) on public.barber_portfolio to authenticated;
grant delete on public.barber_portfolio to authenticated;

-- availability
grant insert (barber_id, weekday, start_time, end_time) on public.availability to authenticated;
grant update (start_time, end_time) on public.availability to authenticated;
grant delete on public.availability to authenticated;

-- bookings: read-only for clients
grant select on public.bookings to authenticated;

-- conversations & messages
grant select on public.conversations to authenticated;
grant insert (customer_id, barber_id, booking_id) on public.conversations to authenticated;
grant select on public.messages to authenticated;
grant insert (conversation_id, body) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;

-- reports
grant select on public.reports to authenticated;
grant insert (target_type, target_id, reason, details) on public.reports to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.barbers           enable row level security;
alter table public.barber_services   enable row level security;
alter table public.barber_portfolio  enable row level security;
alter table public.availability      enable row level security;
alter table public.bookings          enable row level security;
alter table public.reviews           enable row level security;
alter table public.conversations     enable row level security;
alter table public.messages          enable row level security;
alter table public.reports           enable row level security;

-- profiles: yourself, admins, and barbers for their own customers (name on bookings)
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin() or public.barber_has_customer(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- barbers: active ones are public; owners and admins see their own regardless of status
create policy barbers_select on public.barbers for select to anon, authenticated
  using (status = 'active' or profile_id = auth.uid() or public.is_admin());
create policy barbers_insert_own on public.barbers for insert to authenticated
  with check (
    profile_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'barber')
  );
create policy barbers_update_own on public.barbers for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- services / portfolio / availability: public when the barber is public; owner manages
create policy services_select on public.barber_services for select to anon, authenticated
  using ((is_active and public.is_public_barber(barber_id)) or public.owns_barber(barber_id) or public.is_admin());
create policy services_insert_own on public.barber_services for insert to authenticated
  with check (public.owns_barber(barber_id));
create policy services_update_own on public.barber_services for update to authenticated
  using (public.owns_barber(barber_id)) with check (public.owns_barber(barber_id));

create policy portfolio_select on public.barber_portfolio for select to anon, authenticated
  using (public.is_public_barber(barber_id) or public.owns_barber(barber_id) or public.is_admin());
create policy portfolio_insert_own on public.barber_portfolio for insert to authenticated
  with check (public.owns_barber(barber_id));
create policy portfolio_update_own on public.barber_portfolio for update to authenticated
  using (public.owns_barber(barber_id)) with check (public.owns_barber(barber_id));
create policy portfolio_delete_own on public.barber_portfolio for delete to authenticated
  using (public.owns_barber(barber_id));

create policy availability_select on public.availability for select to anon, authenticated
  using (public.is_public_barber(barber_id) or public.owns_barber(barber_id) or public.is_admin());
create policy availability_insert_own on public.availability for insert to authenticated
  with check (public.owns_barber(barber_id));
create policy availability_update_own on public.availability for update to authenticated
  using (public.owns_barber(barber_id)) with check (public.owns_barber(barber_id));
create policy availability_delete_own on public.availability for delete to authenticated
  using (public.owns_barber(barber_id));

-- bookings: the customer, the barber, or an admin
create policy bookings_select on public.bookings for select to authenticated
  using (customer_id = auth.uid() or public.owns_barber(barber_id) or public.is_admin());

-- reviews: visible ones are public; authors and admins also see hidden ones
create policy reviews_select on public.reviews for select to anon, authenticated
  using ((not is_hidden and public.is_public_barber(barber_id)) or customer_id = auth.uid() or public.is_admin());

-- conversations & messages: participants only (admins for moderation of reports)
create policy conversations_select on public.conversations for select to authenticated
  using (customer_id = auth.uid() or public.owns_barber(barber_id) or public.is_admin());
create policy conversations_insert on public.conversations for insert to authenticated
  with check (
    (customer_id = auth.uid() and public.is_public_barber(barber_id))
    or (public.owns_barber(barber_id) and exists (
          select 1 from public.bookings b where b.barber_id = conversations.barber_id and b.customer_id = conversations.customer_id))
  );

create policy messages_select on public.messages for select to authenticated
  using (public.is_conversation_participant(conversation_id) or public.is_admin());
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_conversation_participant(conversation_id));
create policy messages_mark_read on public.messages for update to authenticated
  using (public.is_conversation_participant(conversation_id) and sender_id <> auth.uid())
  with check (public.is_conversation_participant(conversation_id) and sender_id <> auth.uid());

-- reports: reporters see their own; admins see all (admins resolve via the admin backend)
create policy reports_select on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());

-- Keep conversations.last_message_at current
create function public.touch_conversation() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;
create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- Helpers used inside policies must be executable by the API roles.
grant execute on function public.is_admin(), public.owns_barber(uuid), public.is_public_barber(uuid),
  public.barber_has_customer(uuid), public.is_conversation_participant(uuid)
  to anon, authenticated;
