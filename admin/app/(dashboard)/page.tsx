import Link from 'next/link';
import { LoadError, PageHeader } from '@/components/ui';
import { adminClient } from '@/lib/dal';
import { commissionMinor, COMMISSION_RATE, formatSek } from '@/lib/format';

interface Stats {
  customers: number;
  barbers_active: number;
  barbers_pending: number;
  barbers_suspended: number;
  bookings_30d: number;
  completed_30d: number;
  no_show_30d: number;
  cancelled_30d: number;
  gmv_30d_minor: number;
  reviews_30d: number;
  open_reports: number;
}

export default async function Overview() {
  const db = await adminClient();
  const { data, error } = await db.rpc('admin_stats');
  if (error) return <LoadError message={error.message} />;
  const s = data as Stats;
  const finished = s.completed_30d + s.no_show_30d;
  const noShowRate = finished ? Math.round((s.no_show_30d / finished) * 100) : 0;

  return (
    <>
      <PageHeader title="Overview" subtitle="Last 30 days unless noted" />
      {(s.barbers_pending > 0 || s.open_reports > 0) && (
        <div className="notice row" style={{ justifyContent: 'space-between' }}>
          <span>
            {s.barbers_pending > 0 && <>{s.barbers_pending} barber profile{s.barbers_pending > 1 ? 's' : ''} waiting for review. </>}
            {s.open_reports > 0 && <>{s.open_reports} open report{s.open_reports > 1 ? 's' : ''}.</>}
          </span>
          <span className="row">
            {s.barbers_pending > 0 && <Link className="btn" href="/barbers?status=pending_review">Review barbers</Link>}
            {s.open_reports > 0 && <Link className="btn" href="/reports">Open reports</Link>}
          </span>
        </div>
      )}
      <div className="grid">
        <Stat label="Customers (total)" value={s.customers} />
        <Stat label="Active barbers" value={s.barbers_active} hint={`${s.barbers_pending} pending · ${s.barbers_suspended} suspended`} />
        <Stat label="Bookings created" value={s.bookings_30d} />
        <Stat label="Completed appointments" value={s.completed_30d} hint={`${s.cancelled_30d} cancelled`} />
        <Stat label="No-show rate" value={`${noShowRate}%`} hint={`${s.no_show_30d} no-shows`} />
        <Stat label="Booked value (completed)" value={formatSek(s.gmv_30d_minor)} hint={`Commission at ${COMMISSION_RATE * 100}%: ${formatSek(commissionMinor(s.gmv_30d_minor))} (not yet collected)`} />
        <Stat label="New reviews" value={s.reviews_30d} />
        <Stat label="Open reports" value={s.open_reports} />
      </div>
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="card stat">
      <div className="value">{value}</div>
      <div className="label">{label}</div>
      {hint && <div className="faint" style={{ marginTop: 4 }}>{hint}</div>}
    </div>
  );
}
