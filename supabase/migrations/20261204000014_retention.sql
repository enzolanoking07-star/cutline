-- ---------------------------------------------------------------------------
-- Retention: delete or anonymise personal data once the privacy policy
-- (docs/legal/integritetspolicy.md, section 4) no longer allows keeping it.
--
-- purge_expired_data() is run nightly by pg_cron (see supabase/README.md). It works
-- in batches so a large backlog never locks tables for long; a backlog is finished
-- on the following nights. Each run that changes something is written to audit_log.
-- ---------------------------------------------------------------------------

-- One row of retention periods. Change them with SQL (as the service role or in the
-- SQL editor) and update the privacy policy at the same time.
create table public.retention_settings (
  id                          boolean primary key default true check (id),
  booking_months              integer not null default 36 check (booking_months between 1 and 120),
  notification_months         integer not null default 12 check (notification_months between 1 and 120),
  report_months               integer not null default 12 check (report_months between 1 and 120),
  audit_log_months            integer not null default 24 check (audit_log_months between 1 and 120),
  push_token_inactive_months  integer not null default 12 check (push_token_inactive_months between 1 and 120),
  profile_view_days           integer not null default 2 check (profile_view_days between 2 and 365),
  stripe_event_days           integer not null default 90 check (stripe_event_days between 7 and 3650),
  updated_at                  timestamptz not null default now()
);
insert into public.retention_settings default values;

alter table public.retention_settings enable row level security;
revoke all on public.retention_settings from anon, authenticated;
grant select on public.retention_settings to authenticated;
create policy retention_settings_admin_select on public.retention_settings for select to authenticated
  using (public.is_admin());

-- Indexes so the nightly deletes do not scan whole tables.
create index bookings_retention_idx on public.bookings (ends_at)
  where customer_id is not null or note is not null;
create index notifications_created_idx on public.notifications (created_at);
create index reports_closed_idx on public.reports (resolved_at)
  where status in ('resolved', 'dismissed');
create index push_tokens_last_seen_idx on public.push_tokens (last_seen_at);
create index profile_view_events_day_idx on public.profile_view_events (day);
create index stripe_events_received_idx on public.stripe_events (received_at);

create function public.purge_expired_data(p_batch integer default 5000)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  s public.retention_settings;
  n_bookings integer;
  n_notifications integer;
  n_reports integer;
  n_audit integer;
  n_push integer;
  n_views integer;
  n_stripe integer;
  result jsonb;
begin
  if p_batch is null or p_batch not between 1 and 100000 then
    raise exception 'invalid_batch' using errcode = 'P0001';
  end if;
  select * into s from public.retention_settings where id;

  -- Bookings are kept as anonymous history (barber statistics, payments, reviews):
  -- the link to the customer and the customer's note are removed. Status is not
  -- changed, so no notification is sent.
  update public.bookings b
     set customer_id = null, note = null
   where b.id in (select id from public.bookings
                   where ends_at < now() - make_interval(months => s.booking_months)
                     and (customer_id is not null or note is not null)
                   order by ends_at
                   limit p_batch
                   for update skip locked);
  get diagnostics n_bookings = row_count;

  delete from public.notifications
   where id in (select id from public.notifications
                 where created_at < now() - make_interval(months => s.notification_months)
                 limit p_batch);
  get diagnostics n_notifications = row_count;

  -- Only closed reports; open ones wait for a moderator however old they are.
  delete from public.reports
   where id in (select id from public.reports
                 where status in ('resolved', 'dismissed')
                   and resolved_at < now() - make_interval(months => s.report_months)
                 limit p_batch);
  get diagnostics n_reports = row_count;

  delete from public.audit_log
   where id in (select id from public.audit_log
                 where created_at < now() - make_interval(months => s.audit_log_months)
                 limit p_batch);
  get diagnostics n_audit = row_count;

  delete from public.push_tokens
   where token in (select token from public.push_tokens
                    where last_seen_at < now() - make_interval(months => s.push_token_inactive_months)
                    limit p_batch);
  get diagnostics n_push = row_count;

  -- Only needed to count a viewer once per day; the totals live in barbers.profile_views.
  delete from public.profile_view_events
   where (barber_id, viewer_id, day) in (select barber_id, viewer_id, day from public.profile_view_events
                                          where day < current_date - s.profile_view_days
                                          limit p_batch);
  get diagnostics n_views = row_count;

  delete from public.stripe_events
   where event_id in (select event_id from public.stripe_events
                       where received_at < now() - make_interval(days => s.stripe_event_days)
                       limit p_batch);
  get diagnostics n_stripe = row_count;

  result := jsonb_build_object(
    'bookings_anonymised', n_bookings,
    'notifications', n_notifications,
    'reports', n_reports,
    'audit_log', n_audit,
    'push_tokens', n_push,
    'profile_view_events', n_views,
    'stripe_events', n_stripe);
  result := result || jsonb_build_object('more', p_batch in (n_bookings, n_notifications, n_reports, n_audit, n_push, n_views, n_stripe));

  if n_bookings + n_notifications + n_reports + n_audit + n_push + n_views + n_stripe > 0 then
    insert into public.audit_log (actor_id, action, target_type, details)
    values (null, 'retention_purge', 'system', result);
  end if;
  return result;
end;
$$;
revoke execute on function public.purge_expired_data(integer) from public, anon, authenticated;
grant execute on function public.purge_expired_data(integer) to service_role;
