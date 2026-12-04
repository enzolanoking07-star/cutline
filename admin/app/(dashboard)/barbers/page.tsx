import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Empty, LoadError, PageHeader, Pager, Tabs } from '@/components/ui';
import { adminClient } from '@/lib/dal';
import { formatDate } from '@/lib/format';
import { PAGE_SIZE, withQuery } from '@/lib/query';
import { BARBER_STATUSES, cleanQuery, pageNumber, pick } from '@/lib/validation';
import { setBarberStatus } from '../actions';

interface Row {
  id: string;
  display_name: string;
  email: string | null;
  area: string;
  city: string;
  status: string;
  is_verified: boolean;
  rating_average: number;
  rating_count: number;
  services: number;
  portfolio: number;
  bookings_total: number;
  no_shows: number;
  open_reports: number;
  created_at: string;
}

export default async function BarbersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const status = pick(sp.status, BARBER_STATUSES);
  const q = cleanQuery(sp.q);
  const page = pageNumber(sp.page);
  const db = await adminClient();
  const { data, error } = await db.rpc('admin_list_barbers', { p_status: status, p_query: q, p_limit: PAGE_SIZE + 1, p_offset: (page - 1) * PAGE_SIZE });
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);
  const tab = (s: string | null, label: string) => ({ href: withQuery('/barbers', { status: s, q }), label, current: status === s });

  return (
    <>
      <PageHeader title="Barbers" subtitle="Approve new profiles, verify and suspend." />
      <Tabs items={[tab(null, 'All'), tab('pending_review', 'Pending review'), tab('active', 'Active'), tab('suspended', 'Suspended')]} />
      <form className="search" action="/barbers">
        {status && <input type="hidden" name="status" value={status} />}
        <input name="q" defaultValue={q ?? ''} placeholder="Search name, email or area" aria-label="Search barbers" maxLength={100} />
        <button type="submit">Search</button>
      </form>
      {error ? (
        <LoadError message={error.message} />
      ) : rows.length === 0 ? (
        <Empty>No barbers match.</Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Barber</th>
                <th>Status</th>
                <th>Profile</th>
                <th>Activity</th>
                <th>Joined</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/barbers/${b.id}`} style={{ fontWeight: 600 }}>{b.display_name}</Link>
                    {b.is_verified && <span className="faint"> · verified</span>}
                    <div className="faint">{b.email ?? 'no email'} · {b.area}, {b.city}</div>
                  </td>
                  <td><Badge status={b.status} /></td>
                  <td className="muted">{b.services} services · {b.portfolio} photos</td>
                  <td className="muted">
                    {b.bookings_total} bookings · {b.rating_count ? `${Number(b.rating_average).toFixed(2)}★ (${b.rating_count})` : 'no reviews'}
                    {(b.no_shows > 0 || b.open_reports > 0) && (
                      <div className="faint" style={{ color: 'var(--warning)' }}>
                        {b.no_shows > 0 && `${b.no_shows} no-shows `}
                        {b.open_reports > 0 && `${b.open_reports} open reports`}
                      </div>
                    )}
                  </td>
                  <td className="muted">{formatDate(b.created_at)}</td>
                  <td>
                    {b.status === 'pending_review' ? (
                      <ActionForm action={setBarberStatus} fields={{ id: b.id, status: 'active' }} label="Approve" variant="primary" confirmText={`Publish ${b.display_name}'s profile?`} />
                    ) : (
                      <Link className="btn ghost" href={`/barbers/${b.id}`}>Manage</Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} hasMore={(data?.length ?? 0) > PAGE_SIZE} makeHref={(p) => withQuery('/barbers', { status, q, page: p })} />
    </>
  );
}
