-- =============================================================================
-- Cutline: notifications (Phase 8)
--  * In-app notifications are created by database triggers when a booking or
--    review changes, so every path (app, admin, scheduled jobs) notifies alike.
--  * Push: each new notification row is sent by the `send-push` Edge Function
--    (triggered by a Database Webhook) to the user's registered Expo push tokens.
--  * run_scheduled_jobs(): reminders 24 h before, and expiry of requests the
--    barber never answered. Schedule it with pg_cron (see supabase/README.md).
-- =============================================================================

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        text not null check (type in (
                'booking_requested', 'booking_confirmed', 'booking_declined', 'booking_expired',
                'booking_cancelled', 'booking_reminder', 'review_request', 'review_received',
                'review_reply', 'barber_approved', 'barber_suspended')),
  title       text not null check (char_length(title) <= 80),
  body        text not null default '' check (char_length(body) <= 300),
  booking_id  uuid references public.bookings (id) on delete set null,
  barber_id   uuid references public.barbers (id) on delete set null,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.push_tokens (
  token        text primary key check (char_length(token) between 10 and 200),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  platform     text not null check (platform in ('ios', 'android', 'web')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.bookings add column reminder_sent_at timestamptz;

alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;

grant select on public.notifications to authenticated;
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = auth.uid());
-- push_tokens: no direct client access; register/unregister via functions.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function public._notify(p_user uuid, p_type text, p_title text, p_body text,
                               p_booking uuid default null, p_barber uuid default null)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.notifications (user_id, type, title, body, booking_id, barber_id)
  select p_user, p_type, left(p_title, 80), left(coalesce(p_body, ''), 300), p_booking, p_barber
   where p_user is not null;
$$;

/** "Fri 12 Dec 14:30" in the barber's timezone. */
create function public._booking_when(p_starts_at timestamptz, p_tz text)
returns text
language sql stable set search_path = ''
as $$
  select to_char(p_starts_at at time zone coalesce(p_tz, 'Europe/Stockholm'), 'Dy DD Mon HH24:MI');
$$;

-- ---------------------------------------------------------------------------
-- Booking status changes -> notifications for the other party
-- ---------------------------------------------------------------------------
create function public._on_booking_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  br record;
  who text;
  at_text text;
begin
  select b.id, b.profile_id, b.display_name, b.timezone into br from public.barbers b where b.id = new.barber_id;
  at_text := public._booking_when(new.starts_at, br.timezone);
  select coalesce(public.short_display_name(p.full_name), 'A customer') into who from public.profiles p where p.id = new.customer_id;
  who := coalesce(who, 'A customer');

  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform public._notify(br.profile_id, 'booking_requested', 'New booking request',
        who || ' · ' || new.service_name || ' · ' || at_text, new.id, br.id);
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  case new.status
    when 'confirmed' then
      perform public._notify(new.customer_id, 'booking_confirmed', 'Booking confirmed',
        br.display_name || ' confirmed ' || new.service_name || ' · ' || at_text, new.id, br.id);
    when 'rejected' then
      if current_setting('cutline.expiring', true) = 'on' then
        perform public._notify(new.customer_id, 'booking_expired', 'Request expired',
          br.display_name || ' didn''t reply in time. Your ' || at_text || ' request was released.', new.id, br.id);
      else
        perform public._notify(new.customer_id, 'booking_declined', 'Request declined',
          br.display_name || ' can''t take ' || at_text || '. Try another time.', new.id, br.id);
      end if;
    when 'cancelled_by_customer' then
      perform public._notify(br.profile_id, 'booking_cancelled', 'Booking cancelled',
        who || ' cancelled ' || new.service_name || ' · ' || at_text, new.id, br.id);
    when 'cancelled_by_barber' then
      perform public._notify(new.customer_id, 'booking_cancelled', 'Appointment cancelled',
        br.display_name || ' cancelled your ' || at_text || ' appointment.', new.id, br.id);
    when 'completed' then
      perform public._notify(new.customer_id, 'review_request', 'How was your cut?',
        'Rate ' || br.display_name || ' to help others find great barbers.', new.id, br.id);
    else
      null;
  end case;
  return new;
end;
$$;

create trigger bookings_notify
  after insert or update of status on public.bookings
  for each row execute function public._on_booking_change();

-- New review -> barber
create function public._on_review_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._notify((select b.profile_id from public.barbers b where b.id = new.barber_id),
    'review_received', 'New ' || new.rating || '★ review',
    new.author_name || coalesce(': "' || nullif(left(new.comment, 120), '') || '"', ''), new.booking_id, new.barber_id);
  return new;
end;
$$;
create trigger reviews_notify after insert on public.reviews
  for each row execute function public._on_review_insert();

-- Barber approved / suspended -> owner
create function public._on_barber_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'active' then
      perform public._notify(new.profile_id, 'barber_approved', 'Your profile is live',
        'Customers can now find and book you on Cutline.', null, new.id);
    elsif new.status = 'suspended' then
      perform public._notify(new.profile_id, 'barber_suspended', 'Your profile is paused',
        'Your profile is hidden from customers. Contact support for details.', null, new.id);
    end if;
  end if;
  return new;
end;
$$;
create trigger barbers_status_notify after update of status on public.barbers
  for each row execute function public._on_barber_status();

-- ---------------------------------------------------------------------------
-- Client API
-- ---------------------------------------------------------------------------
create function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare n integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  update public.notifications
     set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end;
$$;

create function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_token !~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{10,100}\]$' or p_platform not in ('ios', 'android', 'web') then
    raise exception 'invalid_input';
  end if;
  -- A device belongs to whoever signed in last on it.
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
end;
$$;

create function public.unregister_push_token(p_token text)
returns void
language sql volatile security definer set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Scheduled jobs (pg_cron, every 15 minutes)
-- ---------------------------------------------------------------------------
create function public.run_scheduled_jobs()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  expired int;
  reminded int := 0;
  r record;
begin
  -- Unanswered requests whose time has passed are released (flag tells the trigger why).
  perform set_config('cutline.expiring', 'on', true);
  update public.bookings set status = 'rejected', responded_at = now()
   where status = 'pending' and starts_at <= now();
  get diagnostics expired = row_count;
  perform set_config('cutline.expiring', 'off', true);

  -- Reminders ~24 h before confirmed appointments (once).
  for r in
    update public.bookings bk set reminder_sent_at = now()
      from public.barbers b
     where b.id = bk.barber_id and bk.status = 'confirmed' and bk.reminder_sent_at is null
       and bk.starts_at between now() + interval '2 hours' and now() + interval '24 hours'
    returning bk.id, bk.customer_id, bk.starts_at, bk.service_name, b.id as barber_id, b.display_name, b.timezone, b.address
  loop
    perform public._notify(r.customer_id, 'booking_reminder', 'Reminder: ' || r.service_name,
      r.display_name || ' · ' || public._booking_when(r.starts_at, r.timezone) || ' · ' || r.address, r.id, r.barber_id);
    reminded := reminded + 1;
  end loop;

  return jsonb_build_object('expired', expired, 'reminded', reminded);
end;
$$;

revoke execute on function public._notify(uuid, text, text, text, uuid, uuid), public._booking_when(timestamptz, text),
  public._on_booking_change(), public._on_review_insert(), public._on_barber_status(),
  public.mark_notifications_read(uuid[]), public.register_push_token(text, text),
  public.unregister_push_token(text), public.run_scheduled_jobs()
  from public, anon, authenticated;
grant execute on function public.mark_notifications_read(uuid[]), public.register_push_token(text, text),
  public.unregister_push_token(text) to authenticated;
grant execute on function public.run_scheduled_jobs() to service_role;
