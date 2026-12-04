-- Launch hardening: profile view counting and unreferenced uploads.
begin;

do $$
declare
  oskar uuid := 'c0000000-0000-4000-8000-000000000001';
  adam_barber uuid := 'b0000000-0000-4000-8000-000000000001';
  adam uuid := 'a0000000-0000-4000-8000-000000000001';
  before integer := (select profile_views from public.barbers where id = adam_barber);
  n integer;
begin
  -- Guests are not counted (and cannot call the function at all).
  set local role anon;
  begin
    perform public.increment_profile_view(adam_barber);
    raise exception 'anon could count a view';
  exception when insufficient_privilege then null; end;
  reset role;

  -- A signed-in viewer counts once per day, however often they open the profile.
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  perform public.increment_profile_view(adam_barber);
  perform public.increment_profile_view(adam_barber);
  perform public.increment_profile_view(adam_barber);
  -- Barbers viewing their own profile are not counted.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  perform public.increment_profile_view(adam_barber);
  reset role;
  n := (select profile_views from public.barbers where id = adam_barber) - before;
  if n <> 1 then raise exception 'expected 1 counted view, got %', n; end if;
  if exists (select 1 from public.profile_view_events where viewer_id = adam) then raise exception 'own view stored'; end if;

  -- The event table is not readable by users.
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  begin
    perform 1 from public.profile_view_events;
    raise exception 'view events readable';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

-- Unreferenced uploads: only old files that nothing points to.
do $$
declare
  oskar uuid := 'c0000000-0000-4000-8000-000000000001';
  found_names text[];
begin
  insert into storage.objects (bucket_id, name, owner, created_at) values
    ('avatars',   oskar || '/old-orphan.jpg', oskar, now() - interval '3 days'),
    ('avatars',   oskar || '/fresh.jpg',      oskar, now() - interval '1 hour'),
    ('avatars',   oskar || '/in-use.jpg',     oskar, now() - interval '3 days'),
    ('portfolio', oskar || '/gone.jpg',       oskar, now() - interval '5 days');
  update public.profiles set avatar_url = 'avatars/' || oskar || '/in-use.jpg' where id = oskar;

  select array_agg(name order by name) into found_names from public.storage_orphans(100)
   where name like oskar || '/%';
  if found_names is distinct from array[oskar || '/gone.jpg', oskar || '/old-orphan.jpg'] then
    raise exception 'orphans: %', found_names;
  end if;
end $$;

-- Only the service role may list orphans.
set local role authenticated;
do $$
begin
  perform public.storage_orphans(10);
  raise exception 'authenticated could list orphans';
exception when insufficient_privilege then null; end $$;
rollback;

select 'hardening tests passed';
