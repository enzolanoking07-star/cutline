import Link from 'next/link';
import { Badge, Empty, LoadError, PageHeader, Pager, Tabs } from '@/components/ui';
import { adminClient } from '@/lib/dal';
import { formatDateTime, formatSek } from '@/lib/format';
import { PAGE_SIZE, withQuery } from '@/lib/query';
import { BOOKING_STATUSES, pageNumber, pick } from '@/lib/validation';

interface Row {
  id: string;
  starts_at: string;
  status: string;
  service_name: string;
  price_minor: number;
  barber_id: string;
  barber_name: string;
  customer_name: string | null;
}

export default async function BookingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const status = pick(sp.status, BOOKING_STATUSES);
  const page = pageNumber(sp.page);
  const db = await adminClient();
  const { data, error } = await db.rpc('admin_list_bookings', { p_status: status, p_limit: PAGE_SIZE + 1, p_offset: (page - 1) * PAGE_SIZE });
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);
  const tab = (s: string | null, label: string) => ({ href: withQuery('/bookings', { status: s }), label, current: status === s });

  return (
    <>
      <PageHeader title="Bookings" subtitle="Read-only. Customers and barbers manage their own bookings in the app." />
      <Tabs
        items={[
          tab(null, 'All'),
          tab('pending', 'Pending'),
          tab('confirmed', 'Confirmed'),
          tab('completed', 'Completed'),
          tab('no_show', 'No-show'),
          tab('cancelled_by_customer', 'Cancelled by customer'),
          tab('cancelled_by_barber', 'Cancelled by barber'),
          tab('rejected', 'Declined'),
        ]}
      />
      {error ? (
        <LoadError message={error.message} />
      ) : rows.length === 0 ? (
        <Empty>No bookings.</Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>When</th><th>Service</th><th>Barber</th><th>Customer</th><th>Price</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td>{formatDateTime(b.starts_at)}</td>
                  <td>{b.service_name}</td>
                  <td><Link href={`/barbers/${b.barber_id}`}>{b.barber_name}</Link></td>
                  <td className="muted">{b.customer_name ?? 'Deleted account'}</td>
                  <td>{formatSek(b.price_minor)}</td>
                  <td><Badge status={b.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} hasMore={(data?.length ?? 0) > PAGE_SIZE} makeHref={(p) => withQuery('/bookings', { status, page: p })} />
    </>
  );
}
