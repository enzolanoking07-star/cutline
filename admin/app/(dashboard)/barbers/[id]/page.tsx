import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/ActionForm';
import { Badge, PageHeader } from '@/components/ui';
import { adminClient } from '@/lib/dal';
import { formatDate, formatDateTime, formatSek, mediaUrl } from '@/lib/format';
import { UUID_RE } from '@/lib/validation';
import { removePortfolioItem, setBarberStatus, setBarberVerified, setReviewHidden } from '../../actions';

export default async function BarberDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const db = await adminClient();
  const [{ data: b }, { data: services }, { data: portfolio }, { data: reviews }, { data: audit }] = await Promise.all([
    db.from('barbers').select('*').eq('id', id).maybeSingle(),
    db.from('barber_services').select('id, name, duration_minutes, price_minor, is_active').eq('barber_id', id).order('price_minor'),
    db.from('barber_portfolio').select('id, image_url, caption, created_at').eq('barber_id', id).order('sort_order'),
    db.from('reviews').select('id, rating, comment, author_name, is_hidden, reply, created_at').eq('barber_id', id).order('created_at', { ascending: false }).limit(50),
    db.from('audit_log').select('id, action, reason, created_at').eq('target_id', id).order('created_at', { ascending: false }).limit(20),
  ]);
  if (!b) notFound();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  return (
    <>
      <p style={{ marginBottom: 12 }}><Link href="/barbers" className="faint">← Barbers</Link></p>
      <PageHeader title={b.display_name} subtitle={`${b.address} · ${b.area}, ${b.city} · joined ${formatDate(b.created_at)}`}>
        <div className="row">
          <Badge status={b.status} />
          {b.is_verified && <span className="badge b-active">Verified</span>}
        </div>
      </PageHeader>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginBottom: 24 }}>
        <section className="card stack">
          <h2>Status</h2>
          <p className="muted">
            {b.status === 'pending_review' && 'Hidden from customers until approved. Check the services, address and photos below.'}
            {b.status === 'active' && 'Visible in search and bookable.'}
            {b.status === 'suspended' && 'Hidden from customers. Existing bookings are kept.'}
          </p>
          {b.status !== 'active' && (
            <ActionForm action={setBarberStatus} fields={{ id, status: 'active' }} label={b.status === 'suspended' ? 'Reactivate' : 'Approve and publish'} variant="primary" reason="optional" />
          )}
          {b.status !== 'suspended' && (
            <details>
              <summary className="btn danger">Suspend…</summary>
              <div className="action-panel">
                <ActionForm action={setBarberStatus} fields={{ id, status: 'suspended' }} label="Suspend profile" variant="danger" reason="required" confirmText="Hide this barber from customers?" />
              </div>
            </details>
          )}
        </section>

        <section className="card stack">
          <h2>Verification</h2>
          <p className="muted">Mark as verified after checking identity and business details (BankID verification comes in Phase 11).</p>
          <ActionForm action={setBarberVerified} fields={{ id, verified: String(!b.is_verified) }} label={b.is_verified ? 'Remove verification' : 'Mark as verified'} variant={b.is_verified ? 'danger' : undefined} reason="optional" />
        </section>

        <section className="card stack">
          <h2>About</h2>
          <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{b.bio || 'No bio yet.'}</p>
          <p className="faint">{b.years_experience} years experience · {(b.specialties ?? []).join(', ') || 'no specialties'}</p>
          <p className="faint">Rating {b.rating_count ? `${Number(b.rating_average).toFixed(2)}★ from ${b.rating_count} reviews` : '–'} · {b.profile_views ?? 0} profile views</p>
        </section>
      </div>

      <section className="stack" style={{ marginBottom: 24 }}>
        <h2>Services</h2>
        <div className="table-wrap">
          <table>
            <tbody>
              {(services ?? []).map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td className="muted">{s.duration_minutes} min</td>
                  <td>{formatSek(s.price_minor)}</td>
                  <td>{s.is_active ? <Badge status="active" label="Active" /> : <Badge status="dismissed" label="Inactive" />}</td>
                </tr>
              ))}
              {!services?.length && (
                <tr><td className="muted">No services. The profile cannot be approved until at least one is active.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="stack" style={{ marginBottom: 24 }}>
        <h2>Portfolio ({portfolio?.length ?? 0})</h2>
        {portfolio?.length ? (
          <div className="thumbs">
            {portfolio.map((p) => {
              const src = mediaUrl(p.image_url, supabaseUrl);
              return (
                <figure key={p.id}>
                  {src ? <img src={src} alt={p.caption ?? 'Portfolio photo'} loading="lazy" referrerPolicy="no-referrer" /> : <div style={{ aspectRatio: 1 }} />}
                  <figcaption>
                    <details>
                      <summary className="faint" style={{ color: 'var(--danger)' }}>Remove…</summary>
                      <ActionForm action={removePortfolioItem} fields={{ id: p.id, barberId: id }} label="Remove photo" variant="danger" reason="required" />
                    </details>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        ) : (
          <p className="muted">No photos.</p>
        )}
      </section>

      <section className="stack" style={{ marginBottom: 24 }}>
        <h2>Reviews</h2>
        <div className="table-wrap">
          <table>
            <tbody>
              {(reviews ?? []).map((r) => (
                <tr key={r.id}>
                  <td style={{ width: 70 }}>{r.rating}★</td>
                  <td>
                    <div>{r.comment || <span className="faint">No comment</span>}</div>
                    <div className="faint">{r.author_name} · {formatDate(r.created_at)}{r.reply ? ` · replied: “${r.reply}”` : ''}</div>
                  </td>
                  <td style={{ width: 280 }}>
                    {r.is_hidden ? (
                      <div className="stack" style={{ gap: 6 }}>
                        <Badge status="hidden" label="Hidden" />
                        <ActionForm action={setReviewHidden} fields={{ id: r.id, hidden: 'false', barberId: id }} label="Restore" variant="ghost" />
                      </div>
                    ) : (
                      <details>
                        <summary className="btn ghost">Hide…</summary>
                        <div className="action-panel">
                          <ActionForm action={setReviewHidden} fields={{ id: r.id, hidden: 'true', barberId: id }} label="Hide review" variant="danger" reason="required" />
                        </div>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
              {!reviews?.length && <tr><td className="muted">No reviews.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="stack">
        <h2>History</h2>
        {audit?.length ? (
          <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>
            {audit.map((a) => (
              <li key={a.id}>
                {formatDateTime(a.created_at)} · {a.action}
                {a.reason ? ` · ${a.reason}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No admin actions yet.</p>
        )}
      </section>
    </>
  );
}
