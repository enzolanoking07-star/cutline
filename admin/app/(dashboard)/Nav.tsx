'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/barbers', label: 'Barbers' },
  { href: '/reports', label: 'Reports' },
  { href: '/bookings', label: 'Bookings' },
  { href: '/billing', label: 'Billing' },
  { href: '/users', label: 'Users' },
  { href: '/audit', label: 'Audit log' },
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={(l.href === '/' ? path === '/' : path.startsWith(l.href)) ? 'page' : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
