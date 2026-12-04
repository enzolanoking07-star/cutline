-- =============================================================================
-- Cutline: Swedish notification texts
-- =============================================================================
-- The app is in Swedish, so the notifications the database writes (shown in the
-- app and sent as push) are too. Same functions as before, new wording; dates
-- use Swedish weekday and month names regardless of the server's locale.
-- =============================================================================

/** "fre 12 dec 14:30" in the barber's timezone. */
create or replace function public._booking_when(p_starts_at timestamptz, p_tz text)
returns text
language sql stable set search_path = ''
as $$
  with t as (select p_starts_at at time zone coalesce(p_tz, 'Europe/Stockholm') as v)
  select (array['sön','mån','tis','ons','tor','fre','lör'])[extract(dow from v)::int + 1]
         || ' ' || extract(day from v)::int || ' '
         || (array['jan','feb','mar','apr','maj','jun','jul','aug','sep','okt','nov','dec'])[extract(month from v)::int]
         || ' ' || to_char(v, 'HH24:MI')
    from t;
$$;

create or replace function public._on_booking_change()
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
  select coalesce(public.short_display_name(p.full_name), 'En kund') into who from public.profiles p where p.id = new.customer_id;
  who := coalesce(who, 'En kund');

  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform public._notify(br.profile_id, 'booking_requested', 'Ny bokningsförfrågan',
        who || ' · ' || new.service_name || ' · ' || at_text, new.id, br.id);
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  case new.status
    when 'confirmed' then
      perform public._notify(new.customer_id, 'booking_confirmed', 'Bokningen är bekräftad',
        br.display_name || ' bekräftade ' || new.service_name || ' · ' || at_text, new.id, br.id);
    when 'rejected' then
      if current_setting('cutline.expiring', true) = 'on' then
        perform public._notify(new.customer_id, 'booking_expired', 'Förfrågan har gått ut',
          br.display_name || ' svarade inte i tid. Din förfrågan för ' || at_text || ' har släppts.', new.id, br.id);
      else
        perform public._notify(new.customer_id, 'booking_declined', 'Förfrågan avböjd',
          br.display_name || ' kan inte ta ' || at_text || '. Prova en annan tid.', new.id, br.id);
      end if;
    when 'cancelled_by_customer' then
      perform public._notify(br.profile_id, 'booking_cancelled', 'Bokning avbokad',
        who || ' avbokade ' || new.service_name || ' · ' || at_text, new.id, br.id);
    when 'cancelled_by_barber' then
      perform public._notify(new.customer_id, 'booking_cancelled', 'Tiden är avbokad',
        br.display_name || ' avbokade din tid ' || at_text || '.', new.id, br.id);
    when 'completed' then
      perform public._notify(new.customer_id, 'review_request', 'Hur blev klippningen?',
        'Betygsätt ' || br.display_name || ' och hjälp andra att hitta bra frisörer.', new.id, br.id);
    else
      null;
  end case;
  return new;
end;
$$;

create or replace function public._on_review_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._notify((select b.profile_id from public.barbers b where b.id = new.barber_id),
    'review_received', 'Ny recension ' || new.rating || '★',
    new.author_name || coalesce(': "' || nullif(left(new.comment, 120), '') || '"', ''), new.booking_id, new.barber_id);
  return new;
end;
$$;

create or replace function public._on_barber_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'active' then
      perform public._notify(new.profile_id, 'barber_approved', 'Din profil är publicerad',
        'Kunder kan nu hitta och boka dig på Cutline.', null, new.id);
    elsif new.status = 'suspended' then
      perform public._notify(new.profile_id, 'barber_suspended', 'Din profil är pausad',
        'Din profil är dold för kunder. Kontakta supporten för mer information.', null, new.id);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.run_scheduled_jobs()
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
    perform public._notify(r.customer_id, 'booking_reminder', 'Påminnelse: ' || r.service_name,
      r.display_name || ' · ' || public._booking_when(r.starts_at, r.timezone) || ' · ' || r.address, r.id, r.barber_id);
    reminded := reminded + 1;
  end loop;

  return jsonb_build_object('expired', expired, 'reminded', reminded);
end;
$$;

create or replace function public.reply_to_review(p_review_id uuid, p_reply text)
returns public.reviews
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.reviews;
  clean text := nullif(btrim(coalesce(p_reply, '')), '');
  had_reply boolean;
begin
  select * into r from public.reviews where id = p_review_id;
  if not found or not public.owns_barber(r.barber_id) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if r.is_hidden then
    raise exception 'review_hidden' using errcode = 'P0001';
  end if;
  if clean is not null and char_length(clean) > 500 then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  had_reply := r.reply is not null;

  update public.reviews
     set reply = clean, replied_at = case when clean is null then null else now() end
   where id = p_review_id
  returning * into r;

  if clean is not null and not had_reply then
    perform public._notify(r.customer_id, 'review_reply',
      left((select b.display_name from public.barbers b where b.id = r.barber_id), 50) || ' svarade på din recension',
      left(clean, 160), r.booking_id, r.barber_id);
  end if;
  return r;
end;
$$;
