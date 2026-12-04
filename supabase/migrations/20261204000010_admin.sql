-- =============================================================================
-- Cutline: Phase 10, admin dashboard backend
-- =============================================================================
-- The admin web app uses the admin's own Supabase session (anon key + JWT), never
-- the service-role key. Every admin read that needs joins and every admin action
-- goes through the functions below, which:
--   * check public.is_admin() server-side (raise 'forbidden' otherwise),
--   * validate their input,
--   * write an audit_log row in the same transaction.
-- =============================================================================

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null check (char_length(action) between 3 and 60),
  target_type text not null check (char_length(target_type) between 3 and 30),
  target_id   uuid,
  reason      text check (reason is null or char_length(reason) <= 500),
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_target_idx on public.audit_log (target_type, target_id);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
create policy audit_log_admin_select on public.audit_log for select to authenticated using (public.is_admin());

-- Moderator note on reports
alter table public.reports add column resolution_note text check (resolution_note is null or char_length(resolution_note) <= 500);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function public._require_admin()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  return auth.uid();
end;
$$;

create function public._audit(p_action text, p_target_type text, p_target_id uuid, p_reason text, p_details jsonb default '{}'::jsonb)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, target_type, target_id, reason, details)
  values (auth.uid(), p_action, p_target_type, p_target_id, nullif(left(btrim(coalesce(p_reason, '')), 500), ''), coalesce(p_details, '{}'::jsonb));
$$;

revoke execute on function public._require_admin(), public._audit(text, text, uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Overview
-- ---------------------------------------------------------------------------
create function public.admin_stats()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'customers',        (select count(*) from public.profiles where role = 'customer'),
    'barbers_active',   (select count(*) from public.barbers where status = 'active'),
    'barbers_pending',  (select count(*) from public.barbers where status = 'pending_review'),
    'barbers_suspended',(select count(*) from public.barbers where status = 'suspended'),
    'bookings_30d',     (select count(*) from public.bookings where created_at > now() - interval '30 days'),
    'completed_30d',    (select count(*) from public.bookings where status = 'completed' and starts_at > now() - interval '30 days'),
    'no_show_30d',      (select count(*) from public.bookings where status = 'no_show' and starts_at > now() - interval '30 days'),
    'cancelled_30d',    (select count(*) from public.bookings where status in ('cancelled_by_customer', 'cancelled_by_barber') and starts_at > now() - interval '30 days'),
    'gmv_30d_minor',    (select coalesce(sum(price_minor), 0) from public.bookings where status = 'completed' and starts_at > now() - interval '30 days'),
    'reviews_30d',      (select count(*) from public.reviews where created_at > now() - interval '30 days'),
    'open_reports',     (select count(*) from public.reports where status in ('open', 'reviewing'))
  ) into result;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Barbers
-- ---------------------------------------------------------------------------
create function public.admin_list_barbers(p_status public.barber_status default null, p_query text default null,
                                          p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, profile_id uuid, display_name text, email text, area text, city text, status public.barber_status,
               is_verified boolean, rating_average numeric, rating_count integer, services integer, portfolio integer,
               bookings_total bigint, no_shows bigint, open_reports bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._require_admin();
  if p_query is not null and char_length(p_query) > 100 then raise exception 'invalid_input' using errcode = 'P0001'; end if;
  return query
  select b.id, b.profile_id, b.display_name, u.email::text, b.area, b.city, b.status, b.is_verified,
         b.rating_average::numeric, b.rating_count::integer,
         (select count(*)::integer from public.barber_services s where s.barber_id = b.id and s.is_active),
         (select count(*)::integer from public.barber_portfolio p where p.barber_id = b.id),
         (select count(*) from public.bookings bk where bk.barber_id = b.id),
         (select count(*) from public.bookings bk where bk.barber_id = b.id and bk.status = 'no_show'),
         (select count(*) from public.reports r where r.target_type = 'barber' and r.target_id = b.id and r.status in ('open', 'reviewing')),
         b.created_at
    from public.barbers b
    left join auth.users u on u.id = b.profile_id
   where (p_status is null or b.status = p_status)
     and (p_query is null or b.display_name ilike '%' || p_query || '%' or u.email ilike '%' || p_query || '%' or b.area ilike '%' || p_query || '%')
   order by (b.status = 'pending_review') desc, b.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function public.admin_set_barber_status(p_barber_id uuid, p_status public.barber_status, p_reason text default null)
returns public.barbers
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.barbers;
  old_status public.barber_status;
begin
  perform public._require_admin();
  select status into old_status from public.barbers where id = p_barber_id;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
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

create function public.admin_set_barber_verified(p_barber_id uuid, p_verified boolean, p_reason text default null)
returns public.barbers
language plpgsql volatile security definer set search_path = ''
as $$
declare b public.barbers;
begin
  perform public._require_admin();
  update public.barbers set is_verified = p_verified where id = p_barber_id returning * into b;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform public._audit(case when p_verified then 'barber.verify' else 'barber.unverify' end, 'barber', p_barber_id, p_reason);
  return b;
end;
$$;

create function public.admin_remove_portfolio_item(p_item_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare item public.barber_portfolio;
begin
  perform public._require_admin();
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'reason_required' using errcode = 'P0001'; end if;
  delete from public.barber_portfolio where id = p_item_id returning * into item;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform public._audit('portfolio.remove', 'barber', item.barber_id, p_reason,
                        jsonb_build_object('item_id', item.id, 'image_url', item.image_url));
end;
$$;

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
create function public.admin_set_review_hidden(p_review_id uuid, p_hidden boolean, p_reason text default null)
returns public.reviews
language plpgsql volatile security definer set search_path = ''
as $$
declare r public.reviews;
begin
  perform public._require_admin();
  if p_hidden and nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'reason_required' using errcode = 'P0001'; end if;
  update public.reviews set is_hidden = p_hidden where id = p_review_id returning * into r;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform public._audit(case when p_hidden then 'review.hide' else 'review.unhide' end, 'review', p_review_id, p_reason,
                        jsonb_build_object('barber_id', r.barber_id, 'rating', r.rating));
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create function public.admin_list_reports(p_status public.report_status default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, target_type public.report_target, target_id uuid, reason text, details text, status public.report_status,
               resolution_note text, created_at timestamptz, resolved_at timestamptz, reporter_name text, target_label text,
               target_excerpt text, target_barber_id uuid, target_hidden boolean, reports_on_target bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._require_admin();
  return query
  select r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.resolution_note, r.created_at, r.resolved_at,
         rp.full_name,
         case r.target_type
           when 'review'  then (select 'Review by ' || rv.author_name || ' of ' || b.display_name || ' (' || rv.rating || '★)'
                                  from public.reviews rv join public.barbers b on b.id = rv.barber_id where rv.id = r.target_id)
           when 'barber'  then (select 'Barber ' || b.display_name from public.barbers b where b.id = r.target_id)
           when 'profile' then (select 'User ' || p.full_name from public.profiles p where p.id = r.target_id)
           when 'message' then 'Message'
         end,
         case r.target_type
           when 'review'  then (select left(rv.comment, 280) from public.reviews rv where rv.id = r.target_id)
           when 'barber'  then (select left(b.bio, 280) from public.barbers b where b.id = r.target_id)
           when 'message' then (select left(m.body, 280) from public.messages m where m.id = r.target_id)
           else null
         end,
         case r.target_type
           when 'review' then (select rv.barber_id from public.reviews rv where rv.id = r.target_id)
           when 'barber' then r.target_id
           else null
         end,
         case r.target_type when 'review' then (select rv.is_hidden from public.reviews rv where rv.id = r.target_id) else null end,
         (select count(*) from public.reports o where o.target_type = r.target_type and o.target_id = r.target_id)
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
   where (p_status is null and r.status in ('open', 'reviewing')) or r.status = p_status
   order by r.created_at asc
   limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function public.admin_resolve_report(p_report_id uuid, p_status public.report_status, p_note text default null)
returns public.reports
language plpgsql volatile security definer set search_path = ''
as $$
declare r public.reports;
begin
  perform public._require_admin();
  if p_status not in ('reviewing', 'resolved', 'dismissed') then raise exception 'invalid_input' using errcode = 'P0001'; end if;
  if p_note is not null and char_length(btrim(p_note)) > 500 then raise exception 'invalid_input' using errcode = 'P0001'; end if;
  update public.reports
     set status = p_status,
         resolution_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), resolution_note),
         resolved_by = case when p_status = 'reviewing' then null else auth.uid() end,
         resolved_at = case when p_status = 'reviewing' then null else now() end
   where id = p_report_id
  returning * into r;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform public._audit('report.' || p_status::text, 'report', p_report_id, p_note,
                        jsonb_build_object('target_type', r.target_type, 'target_id', r.target_id));
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bookings & users (read-only overviews)
-- ---------------------------------------------------------------------------
create function public.admin_list_bookings(p_status public.booking_status default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, starts_at timestamptz, status public.booking_status, service_name text, price_minor integer,
               barber_id uuid, barber_name text, customer_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._require_admin();
  return query
  select bk.id, bk.starts_at, bk.status, bk.service_name, bk.price_minor, bk.barber_id, b.display_name, p.full_name, bk.created_at
    from public.bookings bk
    join public.barbers b on b.id = bk.barber_id
    left join public.profiles p on p.id = bk.customer_id
   where p_status is null or bk.status = p_status
   order by bk.starts_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function public.admin_list_users(p_query text default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, full_name text, email text, role public.user_role, city text, created_at timestamptz,
               bookings bigint, no_shows bigint, reports_against bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._require_admin();
  if p_query is not null and char_length(p_query) > 100 then raise exception 'invalid_input' using errcode = 'P0001'; end if;
  return query
  select p.id, p.full_name, u.email::text, p.role, p.city, p.created_at,
         (select count(*) from public.bookings bk where bk.customer_id = p.id),
         (select count(*) from public.bookings bk where bk.customer_id = p.id and bk.status = 'no_show'),
         (select count(*) from public.reports r where r.target_type = 'profile' and r.target_id = p.id)
    from public.profiles p
    left join auth.users u on u.id = p.id
   where p_query is null or p.full_name ilike '%' || p_query || '%' or u.email ilike '%' || p_query || '%'
   order by p.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

grant execute on function
  public.admin_stats(),
  public.admin_list_barbers(public.barber_status, text, integer, integer),
  public.admin_set_barber_status(uuid, public.barber_status, text),
  public.admin_set_barber_verified(uuid, boolean, text),
  public.admin_remove_portfolio_item(uuid, text),
  public.admin_set_review_hidden(uuid, boolean, text),
  public.admin_list_reports(public.report_status, integer, integer),
  public.admin_resolve_report(uuid, public.report_status, text),
  public.admin_list_bookings(public.booking_status, integer, integer),
  public.admin_list_users(text, integer, integer)
to authenticated;
