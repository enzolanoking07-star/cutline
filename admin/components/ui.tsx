import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATUS_LABEL } from '@/lib/format';

export function Badge({ status, label }: { status: string; label?: string }) {
  return <span className={`badge b-${status}`}>{label ?? STATUS_LABEL[status] ?? status}</span>;
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Tabs({ items }: { items: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav className="tabs" aria-label="Filter">
      {items.map((t) => (
        <Link key={t.href} href={t.href as never} aria-current={t.current ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({ page, hasMore, makeHref }: { page: number; hasMore: boolean; makeHref: (p: number) => string }) {
  if (page === 1 && !hasMore) return null;
  return (
    <div className="pager">
      {page > 1 ? <Link className="btn ghost" href={makeHref(page - 1) as never}>← Previous</Link> : <span />}
      {hasMore ? <Link className="btn ghost" href={makeHref(page + 1) as never}>Next →</Link> : <span />}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="card muted" style={{ textAlign: 'center', padding: 40 }}>
      {children}
    </div>
  );
}

export function LoadError({ message }: { message: string }) {
  return (
    <div className="card error" role="alert">
      Could not load data: {message}
    </div>
  );
}
