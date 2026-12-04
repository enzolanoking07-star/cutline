-- =============================================================================
-- Cutline: launch hardening
-- =============================================================================
--  1. Admin rights require multi-factor authentication. is_admin() (used by every
--     admin policy and admin_* function) is true only for an admin whose session
--     is at assurance level aal2 (password + TOTP). has_admin_role() tells the
--     dashboard login that the account is an admin who still has to pass MFA.
--  2. Profile views are counted once per signed-in viewer, barber and day (no
--     more inflating the counter from a script; guests are not counted).
--  3. storage_orphans() lists uploaded files no longer referenced anywhere, for the
--     storage-cleanup Edge Function (files must be deleted through the Storage API).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Admin MFA
-- ---------------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create function public.has_admin_role() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'); $$;

revoke execute on function public.has_admin_role() from public, anon;
grant execute on function public.has_admin_role() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Profile views: one per signed-in viewer, barber and day
-- ---------------------------------------------------------------------------
create table public.profile_view_events (
  barber_id  uuid not null references public.barbers (id) on delete cascade,
  viewer_id  uuid not null references public.profiles (id) on delete cascade,
  day        date not null default current_date,
  primary key (barber_id, viewer_id, day)
);
create index profile_view_events_viewer_idx on public.profile_view_events (viewer_id, day);
alter table public.profile_view_events enable row level security;
revoke all on public.profile_view_events from anon, authenticated;

create or replace function public.increment_profile_view(p_barber_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  counted integer;
begin
  if me is null then return; end if;
  -- Keep the table small: a viewer's rows from before yesterday are no longer needed.
  delete from public.profile_view_events where viewer_id = me and day < current_date - 1;
  insert into public.profile_view_events (barber_id, viewer_id)
  select b.id, me from public.barbers b
   where b.id = p_barber_id and b.status = 'active' and b.profile_id <> me
  on conflict do nothing;
  get diagnostics counted = row_count;
  if counted = 1 then
    update public.barbers set profile_views = profile_views + 1 where id = p_barber_id;
  end if;
end;
$$;
revoke execute on function public.increment_profile_view(uuid) from public, anon;
grant execute on function public.increment_profile_view(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Unreferenced uploads
-- ---------------------------------------------------------------------------
create function public.storage_orphans(p_limit integer default 500)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = ''
as $$
  with used as (
    select avatar_url as v from public.profiles where avatar_url is not null
    union select avatar_url from public.barbers where avatar_url is not null
    union select cover_url from public.barbers where cover_url is not null
    union select image_url from public.barber_portfolio
  )
  select o.bucket_id, o.name
    from storage.objects o
   where o.bucket_id in ('avatars', 'portfolio')
     and o.created_at < now() - interval '1 day'   -- never touch an upload that is still being saved
     and not exists (select 1 from used where used.v = o.bucket_id || '/' || o.name)
   order by o.created_at
   limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;
revoke execute on function public.storage_orphans(integer) from public, anon, authenticated;
grant execute on function public.storage_orphans(integer) to service_role;
