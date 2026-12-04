import { redirect } from 'next/navigation';
import { signOut } from '@/app/(dashboard)/actions';
import { requireAdminRole } from '@/lib/dal';
import { createClient } from '@/lib/supabase/server';
import { MfaForm } from './MfaForm';

export default async function MfaPage() {
  const user = await requireAdminRole();
  const db = await createClient();
  const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === 'aal2') redirect('/');
  const { data: factors } = await db.auth.mfa.listFactors();
  const verified = (factors?.all ?? []).find((f) => f.factor_type === 'totp' && f.status === 'verified');

  return (
    <div className="login">
      <div className="card">
        <div>
          <div className="brand" style={{ padding: 0 }}>CUTLINE</div>
          <h1 style={{ marginTop: 12 }}>Two-step verification</h1>
          <p className="muted">Signed in as {user.email}</p>
        </div>
        <MfaForm factorId={verified?.id} />
        <form action={signOut}>
          <button className="ghost" type="submit">Sign out</button>
        </form>
      </div>
    </div>
  );
}
