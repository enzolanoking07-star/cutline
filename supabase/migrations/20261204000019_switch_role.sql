-- =============================================================================
-- Switch account type: a customer can become a barber and back.
--
--  * switch_my_role(p_role) is the only way a non-admin changes profiles.role.
--  * Blocked while the account has upcoming bookings on the side it leaves.
--  * Leaving the barber role hides the public profile (status 'suspended',
--    left_by_owner = true). Coming back sends it to review again; a profile an
--    admin suspended stays suspended.
-- =============================================================================

alter table public.barbers add column if not exists left_by_owner boolean not null default false;

-- The role guard lets switch_my_role through via a transaction-local flag.
create or replace function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and coalesce(auth.role(), '') <> 'service_role'
     and not public.is_admin()
     and coalesce(current_setting('cutline.role_switch', true), '') <> new.id::text then
    raise exception 'role_change_forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.switch_my_role(p_role public.user_role)
returns public.user_role
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  cur public.user_role;
  b public.barbers;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_role not in ('customer', 'barber') then raise exception 'invalid_input' using errcode = 'P0001'; end if;
  select role into cur from public.profiles where id = me for update;
  if cur is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if cur = 'admin' then raise exception 'role_change_forbidden' using errcode = '42501'; end if;
  if cur = p_role then return cur; end if;

  select * into b from public.barbers where profile_id = me for update;

  if cur = 'customer' then
    if exists (select 1 from public.bookings
                where customer_id = me and status in ('pending', 'confirmed') and ends_at > now()) then
      raise exception 'has_upcoming_bookings' using errcode = 'P0001';
    end if;
    if b.id is not null and b.left_by_owner then
      update public.barbers set status = 'pending_review', left_by_owner = false where id = b.id;
    end if;
  else
    if b.id is not null then
      if exists (select 1 from public.bookings
                  where barber_id = b.id and status in ('pending', 'confirmed') and ends_at > now()) then
        raise exception 'has_upcoming_bookings' using errcode = 'P0001';
      end if;
      if b.status <> 'suspended' then
        update public.barbers set status = 'suspended', left_by_owner = true where id = b.id;
      end if;
    end if;
  end if;

  perform set_config('cutline.role_switch', me::text, true);
  update public.profiles set role = p_role where id = me;
  perform set_config('cutline.role_switch', '', true);
  return p_role;
end;
$$;

revoke all on function public.switch_my_role(public.user_role) from public, anon;
grant execute on function public.switch_my_role(public.user_role) to authenticated;

-- An admin must not re-publish a profile its owner took down.
create or replace function public.admin_set_barber_status(p_barber_id uuid, p_status public.barber_status, p_reason text default null)
returns public.barbers
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.barbers;
  old_status public.barber_status;
  owner_left boolean;
begin
  perform public._require_admin();
  select status, left_by_owner into old_status, owner_left from public.barbers where id = p_barber_id;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if owner_left and p_status <> 'suspended' then
    raise exception 'owner_left' using errcode = 'P0001';
  end if;
  if p_status = 'suspended' and nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  if p_status = 'active' and not exists (select 1 from public.barber_services s where s.barber_id = p_barber_id and s.is_active) then
    raise exception 'barber_incomplete' using errcode = 'P0001';
  end if;
  update public.barbers set status = p_status where id = p_barber_id returning * into b;
  perform public._audit('barber.status', 'barber', p_barber_id, p_reason,
                        jsonb_build_object('from', old_status, 'to', p_status));
  return b;
end;
$$;
