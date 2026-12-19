import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Empty, LoadError, PageHeader, Pager, Tabs } from '@/components/ui';
import { adminClient } from '@/lib/dal';
import { formatDateTime, REASON_LABEL } from '@/lib/format';
import { PAGE_SIZE, withQuery } from '@/lib/query';
import { pageNumber, pick, REPORT_STATUSES } from '@/lib/validation';
import { resolveReport, setCutRequestRemoved, setReviewHidden } from '../actions';

interface Row {
  id: string;
  target_type: 'review' | 'barber' | 'profile' | 'message' | 'cut_request';
  target_id: string;
  reason: string;
  details: string | null;
  status: string;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
  reporter_name: string | null;
  target_label: string | null;
  target_excerpt: string | null;
  target_barber_id: string | null;
  target_hidden: boolean | null;
  reports_on_target: number;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const status = pick(sp.status, REPORT_STATUSES);
  const page = pageNumber(sp.page);
  const db = await adminClient();
  const { data, error } = await db.rpc('admin_list_reports', { p_status: status, p_limit: PAGE_SIZE + 1, p_offset: (page - 1) * PAGE_SIZE });
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);
  const tab = (s: string | null, label: string) => ({ href: withQuery('/reports', { status: s }), label, current: status === s });

  return (
    <>
      <PageHeader title="Reports" subtitle="Oldest first. Reporters are never shown to the reported person." />
      <Tabs items={[tab(null, 'Queue'), tab('resolved', 'Resolved'), tab('dismissed', 'Dismissed')]} />
      {error ? (
        <LoadError message={error.message} />
      ) : rows.length === 0 ? (
        <Empty>{status ? 'Nothing here.' : 'The queue is empty. 🎉'}</Empty>
      ) : (
        <div className="stack">
          {rows.map((r) => (
            <article key={r.id} className="card stack">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row">
                  <Badge status={r.status} />
                  <strong>{REASON_LABEL[r.reason] ?? r.reason}</strong>
                  <span className="muted">· {r.target_label ?? `${r.target_type} (deleted)`}</span>
                  {r.reports_on_target > 1 && <span className="badge b-pending">{r.reports_on_target} reports on this</span>}
                </div>
                <span className="faint">{formatDateTime(r.created_at)} · by {r.reporter_name ?? 'deleted account'}</span>
              </div>
              {r.target_excerpt && <blockquote className="muted" style={{ margin: 0, paddingLeft: 12, borderLeft: '2px solid var(--border-strong)' }}>{r.target_excerpt}</blockquote>}
              {r.details && <p><span className="faint">Reporter: </span>{r.details}</p>}
              {r.resolution_note && <p className="faint">Note: {r.resolution_note}</p>}
              <div className="row" style={{ alignItems: 'flex-start' }}>
                {r.target_barber_id && <Link className="btn ghost" href={`/barbers/${r.target_barber_id}`}>Open barber</Link>}
                {r.target_type === 'review' && r.target_hidden === false && (
                  <details>
                    <summary className="btn danger">Hide review…</summary>
                    <div className="action-panel">
                      <ActionForm action={setReviewHidden} fields={{ id: r.target_id, hidden: 'true', barberId: r.target_barber_id ?? '' }} label="Hide review" variant="danger" reason="required" />
                    </div>
                  </details>
                )}
                {r.target_type === 'review' && r.target_hidden && <Badge status="hidden" label="Review hidden" />}
                {r.target_type === 'cut_request' && r.target_hidden === false && (
                  <details>
                    <summary className="btn danger">Remove request…</summary>
                    <div className="action-panel">
                      <ActionForm action={setCutRequestRemoved} fields={{ id: r.target_id, removed: 'true' }} label="Remove request" variant="danger" reason="required" />
                    </div>
                  </details>
                )}
                {r.target_type === 'cut_request' && r.target_hidden && (
                  <>
                    <Badge status="hidden" label="Request removed" />
                    <ActionForm action={setCutRequestRemoved} fields={{ id: r.target_id, removed: 'false' }} label="Restore request" variant="ghost" />
                  </>
                )}
                {(r.status === 'open' || r.status === 'reviewing') && (
                  <details>
                    <summary className="btn primary">Close report…</summary>
                    <div className="action-panel">
                      <ActionForm action={resolveReport} fields={{ id: r.id, status: 'resolved' }} label="Resolved (action taken)" variant="primary" reason="optional" />
                      <ActionForm action={resolveReport} fields={{ id: r.id, status: 'dismissed' }} label="Dismiss (no violation)" variant="ghost" />
                    </div>
                  </details>
                )}
                {r.status === 'open' && <ActionForm action={resolveReport} fields={{ id: r.id, status: 'reviewing' }} label="Mark in review" variant="ghost" />}
              </div>
            </article>
          ))}
        </div>
      )}
      <Pager page={page} hasMore={(data?.length ?? 0) > PAGE_SIZE} makeHref={(p) => withQuery('/reports', { status, page: p })} />
    </>
  );
}
