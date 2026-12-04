import type { ReactNode } from 'react';
import { requireAdmin } from '@/lib/dal';
import { signOut } from './actions';
import { Nav } from './Nav';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const me = await requireAdmin();
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">CUTLINE · ADMIN</div>
        <Nav />
        <div className="me">
          <div>
            <div style={{ fontWeight: 600 }}>{me.name}</div>
            <div className="faint">{me.email}</div>
          </div>
          <form action={signOut}>
            <button type="submit" className="ghost">Sign out</button>
          </form>
        </div>
      </aside>
      <main>{children}</main>
    </div>
  );
}
