import { Badge, Empty, LoadError, PageHeader, Pager } from '@/components/ui';
import { adminClient } from '@/lib/dal';
import { formatDate } from '@/lib/format';
import { PAGE_SIZE, withQuery } from '@/lib/query';
import { cleanQuery, pageNumber } from '@/lib/validation';

interface Row {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  city: string | null;
  created_at: string;
  bookings: number;
  no_shows: number;
  reports_against: number;
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = cleanQuery(sp.q);
  const page = pageNumber(sp.page);
  const db = await adminClient();
  const { data, error } = await db.rpc('admin_list_users', { p_query: q, p_limit: PAGE_SIZE + 1, p_offset: (page - 1) * PAGE_SIZE });
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);

  return (
    <>
      <PageHeader title="Users" subtitle="All accounts. Roles are assigned at sign-up; admin rights are granted only in the database." />
      <form className="search" action="/users">
        <input name="q" defaultValue={q ?? ''} placeholder="Search name or email" aria-label="Search users" maxLength={100} />
        <button type="submit">Search</button>
      </form>
      {error ? (
        <LoadError message={error.message} />
      ) : rows.length === 0 ? (
        <Empty>No users match.</Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Role</th><th>Bookings</th><th>Flags</th><th>Joined</th></tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{u.full_name || '–'}</div>
                    <div className="faint">{u.email ?? 'no email'}{u.city ? ` · ${u.city}` : ''}</div>
                  </td>
                  <td><Badge status={u.role === 'admin' ? 'pending' : 'dismissed'} label={u.role} /></td>
                  <td className="muted">{u.bookings}</td>
                  <td className="muted">
                    {u.no_shows > 0 && <span style={{ color: 'var(--warning)' }}>{u.no_shows} no-shows </span>}
                    {u.reports_against > 0 && <span style={{ color: 'var(--danger)' }}>{u.reports_against} reports</span>}
                    {!u.no_shows && !u.reports_against && '–'}
                  </td>
                  <td className="muted">{formatDate(u.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} hasMore={(data?.length ?? 0) > PAGE_SIZE} makeHref={(p) => withQuery('/users', { q, page: p })} />
    </>
  );
}
