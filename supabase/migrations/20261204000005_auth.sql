-- =============================================================================
-- Cutline: authentication support (Phase 5)
--  * get_my_context(): one call after sign-in returns role + barber profile state
--  * Account deletion (GDPR / App Store requirement):
--      - booking history survives the deletion of either party (FKs set null)
--      - prepare_account_deletion() cancels future bookings and suspends a
--        barber's public profile; callable ONLY by the service role from the
--        delete-account Edge Function, which then deletes the auth user.
-- =============================================================================

-- Booking history must outlive deleted accounts (barbers keep records; customers keep receipts).
alter table public.bookings alter column customer_id drop not null;
alter table public.bookings drop constraint bookings_customer_id_fkey;
alter table public.bookings add constraint bookings_customer_id_fkey
  foreign key (customer_id) references public.profiles (id) on delete set null;

-- A barber's row (name, services) stays for history but loses its owner and is suspended.
alter table public.barbers alter column profile_id drop not null;
alter table public.barbers drop constraint barbers_profile_id_fkey;
alter table public.barbers add constraint barbers_profile_id_fkey
  foreign key (profile_id) references public.profiles (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Session context for the app (security invoker: RLS applies)
-- ---------------------------------------------------------------------------
create function public.get_my_context()
returns table (
  user_id uuid,
  role public.user_role,
  full_name text,
  barber_id uuid,
  barber_status public.barber_status
)
language sql stable security invoker set search_path = ''
as $$
  select p.id, p.role, p.full_name, b.id, b.status
    from public.profiles p
    left join public.barbers b on b.profile_id = p.id
   where p.id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Account deletion (service role only)
-- ---------------------------------------------------------------------------
create function public.prepare_account_deletion(p_user_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  -- Customer side: cancel future requests/appointments.
  update public.bookings
     set status = 'cancelled_by_customer', cancelled_at = now()
   where customer_id = p_user_id and status in ('pending', 'confirmed') and starts_at > now();

  -- Barber side: release customers' future appointments and hide the public profile.
  update public.bookings bk
     set status = case when bk.status = 'pending' then 'rejected'::public.booking_status
                       else 'cancelled_by_barber'::public.booking_status end,
         cancelled_at = case when bk.status = 'confirmed' then now() else bk.cancelled_at end,
         responded_at = case when bk.status = 'pending' then now() else bk.responded_at end
    from public.barbers b
   where b.id = bk.barber_id and b.profile_id = p_user_id
     and bk.status in ('pending', 'confirmed') and bk.starts_at > now();

  update public.barbers
     set status = 'suspended', avatar_url = null, cover_url = null, bio = '', address = ''
   where profile_id = p_user_id;

  -- Portfolio images are personal data of the barber.
  delete from public.barber_portfolio bp
   using public.barbers b
   where b.id = bp.barber_id and b.profile_id = p_user_id;
end;
$$;

revoke execute on function public.get_my_context(), public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.get_my_context() to authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
