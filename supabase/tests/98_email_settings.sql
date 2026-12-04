-- Email notification setting: on by default, and only the owner can change it.
begin;

do $$
declare
  oskar uuid := 'c0000000-0000-4000-8000-000000000001';
  adam uuid := 'a0000000-0000-4000-8000-000000000001';
  n integer;
begin
  if exists (select 1 from public.profiles where email_notifications is distinct from true) then
    raise exception 'email notifications should default to on';
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  update public.profiles set email_notifications = false where id = oskar;
  -- Someone else's row is not visible for update.
  update public.profiles set email_notifications = false where id = adam;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'could change another user''s email setting'; end if;
  reset role;

  if (select email_notifications from public.profiles where id = oskar) then raise exception 'own setting not saved'; end if;
  if not (select email_notifications from public.profiles where id = adam) then raise exception 'other user changed'; end if;

  -- Guests cannot change anything.
  set local role anon;
  begin
    update public.profiles set email_notifications = false;
    raise exception 'anon could update profiles';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;

select 'email settings tests passed';
