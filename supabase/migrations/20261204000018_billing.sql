-- =============================================================================
-- Cutline: monthly billing report (admin)
--
-- Business model: barbers pay a fee only for NEW customers that Cutline brings them.
-- A billable visit is a completed booking in the month whose customer had no earlier
-- completed visit with the same barber. Returning customers are free.
-- Until card payments are switched on, the admin invoices barbers from this report.
-- Month boundaries follow Swedish time.
-- =============================================================================

create function public.admin_billing_lines(p_month date)
returns table (
  booking_id uuid,
  starts_at timestamptz,
  barber_id uuid,
  barber_name text,
  barber_email text,
  customer_name text,
  service_name text,
  price_minor integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  m_start timestamptz;
  m_end timestamptz;
begin
  perform public._require_admin();
  if p_month is null or p_month < date '2024-01-01' or p_month > (now() + interval '1 year')::date then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  m_start := date_trunc('month', p_month)::timestamp at time zone 'Europe/Stockholm';
  m_end := (date_trunc('month', p_month) + interval '1 month')::timestamp at time zone 'Europe/Stockholm';

  return query
  select bk.id, bk.starts_at, b.id, b.display_name, u.email::text,
         public.short_display_name(p.full_name), bk.service_name, bk.price_minor
    from public.bookings bk
    join public.barbers b on b.id = bk.barber_id
    left join auth.users u on u.id = b.profile_id
    left join public.profiles p on p.id = bk.customer_id
   where bk.status = 'completed'
     and bk.starts_at >= m_start and bk.starts_at < m_end
     and bk.customer_id is not null
     and not exists (
       select 1 from public.bookings prev
        where prev.barber_id = bk.barber_id and prev.customer_id = bk.customer_id
          and prev.status = 'completed'
          and (prev.starts_at < bk.starts_at or (prev.starts_at = bk.starts_at and prev.id < bk.id)))
   order by b.display_name, bk.starts_at
   limit 5000;
end;
$$;

revoke execute on function public.admin_billing_lines(date) from public;
grant execute on function public.admin_billing_lines(date) to authenticated;
