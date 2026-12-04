-- Phase 12: schema-wide security invariants, so a future migration cannot
-- silently drop RLS or expose a privileged function to signed-out users.

do $$
declare
  missing text;
  exposed text;
begin
  -- Every table in public has row level security enabled.
  select string_agg(c.relname, ', ') into missing
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if missing is not null then raise exception 'tables without RLS: %', missing; end if;

  -- Only these SECURITY DEFINER functions may be called without signing in.
  -- Each one is either a read-only helper keyed on auth.uid() (false for anon)
  -- or public discovery data.
  select string_agg(p.proname, ', ' order by p.proname) into exposed
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in ('barber_has_customer', 'get_available_slots', 'is_admin',
                           'is_conversation_participant', 'is_public_barber', 'next_available_slot',
                           'owns_barber', 'search_barbers');
  if exposed is not null then raise exception 'definer functions callable by anon: %', exposed; end if;

  -- Admin and service-only functions are never callable by anon.
  select string_agg(p.proname, ', ') into exposed
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.proname like 'admin\_%' or p.proname in ('record_identity_verification', 'sync_payment_account',
                                                       'purge_bankid_sessions', 'run_scheduled_jobs', 'storage_orphans',
                                                       'increment_profile_view', 'has_admin_role'))
     and has_function_privilege('anon', p.oid, 'execute');
  if exposed is not null then raise exception 'privileged functions callable by anon: %', exposed; end if;

  -- Service-only functions are not callable by signed-in users either.
  select string_agg(p.proname, ', ') into exposed
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('record_identity_verification', 'sync_payment_account', 'purge_bankid_sessions', 'run_scheduled_jobs',
                       'storage_orphans')
     and has_function_privilege('authenticated', p.oid, 'execute');
  if exposed is not null then raise exception 'service functions callable by authenticated: %', exposed; end if;
end $$;

select 'security audit passed';
