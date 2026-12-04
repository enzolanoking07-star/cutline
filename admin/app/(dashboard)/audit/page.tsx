import Link from 'next/link';
import { Empty, LoadError, PageHeader, Pager } from '@/components/ui';
import { adminClient } from '@/lib/dal';
import { formatDateTime } from '@/lib/format';
import { PAGE_SIZE, withQuery } from '@/lib/query';
import { pageNumber } from '@/lib/validation';

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = pageNumber((await searchParams).page);
  const db = await adminClient();
  const { data, error } = await db
    .from('audit_log')
    .select('id, action, target_type, target_id, reason, details, created_at, actor:profiles!audit_log_actor_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rows = (data ?? []).slice(0, PAGE_SIZE);

  return (
    <>
      <PageHeader title="Audit log" subtitle="Every admin action, newest first. Entries cannot be edited or deleted from the dashboard." />
      {error ? (
        <LoadError message={error.message} />
      ) : rows.length === 0 ? (
        <Empty>No admin actions yet.</Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Reason</th></tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const actor = Array.isArray(a.actor) ? a.actor[0] : a.actor;
                return (
                  <tr key={a.id}>
                    <td className="muted">{formatDateTime(a.created_at)}</td>
                    <td>{actor?.full_name ?? '–'}</td>
                    <td><code>{a.action}</code></td>
                    <td className="muted">
                      {a.target_type === 'barber' && a.target_id ? <Link href={`/barbers/${a.target_id}`}>barber</Link> : a.target_type}
                    </td>
                    <td className="muted">{a.reason ?? '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} hasMore={(data?.length ?? 0) > PAGE_SIZE} makeHref={(p) => withQuery('/audit', { page: p })} />
    </>
  );
}
