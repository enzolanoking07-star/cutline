-- =============================================================================
-- Cutline: Phase 9, verified reviews (replies) and content reports
-- =============================================================================
-- * Reviews are still created only by submit_review() (own completed booking,
--   once, within 60 days). New: the barber can publicly reply once per review
--   (and edit or remove the reply), and the customer is notified.
-- * Reports go through report_content(), which checks that the target exists and
--   is visible to the reporter, de-duplicates open reports and rate-limits.
--   Direct INSERT on reports is revoked.
-- =============================================================================

alter table public.reviews
  add column reply      text check (reply is null or char_length(reply) between 1 and 500),
  add column replied_at timestamptz;

-- ---------------------------------------------------------------------------
-- Barber reply
-- ---------------------------------------------------------------------------
create function public.reply_to_review(p_review_id uuid, p_reply text)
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
      left((select b.display_name from public.barbers b where b.id = r.barber_id), 50) || ' replied to your review',
      left(clean, 160), r.booking_id, r.barber_id);
  end if;
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
revoke insert on public.reports from authenticated;
drop policy if exists reports_insert on public.reports;

-- One open report per reporter and target.
create unique index reports_open_unique on public.reports (reporter_id, target_type, target_id)
  where status in ('open', 'reviewing');

create function public.report_content(
  p_target_type public.report_target,
  p_target_id uuid,
  p_reason text,
  p_details text default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_details text := nullif(btrim(coalesce(p_details, '')), '');
  visible boolean;
  existing uuid;
  result uuid;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_reason is null or p_reason not in ('spam', 'offensive', 'fake', 'inappropriate_photo', 'scam', 'other') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if clean_details is not null and char_length(clean_details) > 1000 then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  -- The target must exist, be visible to the reporter, and not be their own.
  visible := case p_target_type
    when 'review' then exists (
      select 1 from public.reviews r
       where r.id = p_target_id and not r.is_hidden and r.customer_id <> me
         and (public.is_public_barber(r.barber_id) or public.owns_barber(r.barber_id)))
    when 'barber' then exists (
      select 1 from public.barbers b where b.id = p_target_id and b.status = 'active' and b.profile_id <> me)
    when 'profile' then p_target_id <> me and exists (
      select 1 from public.bookings bk join public.barbers b on b.id = bk.barber_id
       where (bk.customer_id = p_target_id and b.profile_id = me)
          or (bk.customer_id = me and b.profile_id = p_target_id))
    when 'message' then exists (
      select 1 from public.messages m
       where m.id = p_target_id and m.sender_id <> me and public.is_conversation_participant(m.conversation_id))
    else false
  end;
  if not visible then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;

  select id into existing from public.reports
   where reporter_id = me and target_type = p_target_type and target_id = p_target_id
     and status in ('open', 'reviewing');
  if found then
    return existing;  -- idempotent: already reported and still open
  end if;

  if (select count(*) from public.reports where reporter_id = me and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason, details)
  values (me, p_target_type, p_target_id, p_reason, clean_details)
  returning id into result;
  return result;
end;
$$;

grant execute on function public.reply_to_review(uuid, text) to authenticated;
grant execute on function public.report_content(public.report_target, uuid, text, text) to authenticated;
