import Link from 'next/link';
import { Empty, LoadError, PageHeader } from '@/components/ui';
import { BillingLine, groupInvoices, monthLabel, parseFeeKr, parseMonth, shiftMonth, MAX_FEE_KR } from '@/lib/billing';
import { adminClient } from '@/lib/dal';
import { formatDateTime, formatSek } from '@/lib/format';
import { withQuery } from '@/lib/query';

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const month = parseMonth(sp.month);
  const feeKr = parseFeeKr(sp.fee);
  const db = await adminClient();
  const { data, error } = await db.rpc('admin_billing_lines', { p_month: month });
  const invoices = groupInvoices((data ?? []) as BillingLine[], feeKr);
  const total = invoices.reduce((s, i) => s + i.feeMinor, 0);
  const newCustomers = invoices.reduce((s, i) => s + i.newCustomers, 0);
  const link = (m: string) => withQuery('/billing', { month: m, fee: feeKr });

  return (
    <>
      <PageHeader
        title="Billing"
        subtitle="Barbers pay only for new customers: a customer's first completed visit with that barber. Returning customers are free. Invoice each barber from this list."
      />
      <div className="card" style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Link className="btn ghost" href={link(shiftMonth(month, -1)) as never}>← Previous</Link>
          <strong>{monthLabel(month)}</strong>
          <Link className="btn ghost" href={link(shiftMonth(month, 1)) as never}>Next →</Link>
        </div>
        <form className="row" method="get" action="/billing">
          <input type="hidden" name="month" value={month.slice(0, 7)} />
          <label htmlFor="fee">Fee per new customer (kr)</label>
          <input id="fee" name="fee" type="number" min={0} max={MAX_FEE_KR} step={1} defaultValue={feeKr} style={{ width: 100 }} />
          <button className="btn" type="submit">Update</button>
        </form>
        <div className="row">
          <span>New customers: <strong>{newCustomers}</strong></span>
          <span className="muted">·</span>
          <span>To invoice: <strong>{formatSek(total)}</strong></span>
        </div>
      </div>

      {error ? (
        <LoadError message={error.message} />
      ) : invoices.length === 0 ? (
        <Empty>No new customers in {monthLabel(month)}.</Empty>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {invoices.map((inv) => (
            <details key={inv.barberId} className="card">
              <summary className="row" style={{ justifyContent: 'space-between', cursor: 'pointer' }}>
                <span>
                  <Link href={`/barbers/${inv.barberId}` as never}>{inv.barberName}</Link>
                  <span className="muted"> · {inv.email ?? 'no email'}</span>
                </span>
                <span>
                  {inv.newCustomers} new × {feeKr} kr = <strong>{formatSek(inv.feeMinor)}</strong>
                </span>
              </summary>
              <div className="table-wrap" style={{ marginTop: 12 }}>
                <table>
                  <thead>
                    <tr><th>Visit</th><th>Customer</th><th>Service</th><th>Price</th><th>Fee</th></tr>
                  </thead>
                  <tbody>
                    {inv.lines.map((l) => (
                      <tr key={l.booking_id}>
                        <td>{formatDateTime(l.starts_at)}</td>
                        <td>{l.customer_name ?? 'Deleted account'}</td>
                        <td>{l.service_name}</td>
                        <td>{formatSek(l.price_minor)}</td>
                        <td>{feeKr} kr</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </div>
      )}
    </>
  );
}
