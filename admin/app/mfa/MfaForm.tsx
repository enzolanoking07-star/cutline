'use client';

import { useActionState } from 'react';
import { startEnrollment, verifyCode, type MfaState } from './actions';

function CodeForm({ factorId, state, action, pending }: { factorId: string; state: MfaState; action: (f: FormData) => void; pending: boolean }) {
  return (
    <form action={action} className="stack">
      <input type="hidden" name="factorId" value={factorId} />
      <label>
        6-digit code
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="primary" type="submit" disabled={pending}>
        {pending ? 'Checking…' : 'Verify'}
      </button>
    </form>
  );
}

export function MfaForm({ factorId }: { factorId?: string }) {
  const [verifyState, verifyAction, verifying] = useActionState<MfaState, FormData>(verifyCode, {});
  const [enrolState, enrolAction, enrolling] = useActionState<MfaState>(startEnrollment, {});

  if (factorId) {
    return (
      <>
        <p className="muted">Enter the code from your authenticator app to continue.</p>
        <CodeForm factorId={factorId} state={verifyState} action={verifyAction} pending={verifying} />
      </>
    );
  }

  if (!enrolState.factorId) {
    return (
      <form action={enrolAction} className="stack">
        <p className="muted">
          Admin access needs two-step verification. You need an authenticator app (1Password, Google Authenticator, Microsoft
          Authenticator …).
        </p>
        {enrolState.error && <p className="error" role="alert">{enrolState.error}</p>}
        <button className="primary" type="submit" disabled={enrolling}>
          {enrolling ? 'Starting…' : 'Set up two-step verification'}
        </button>
      </form>
    );
  }

  const state = verifyState.error ? verifyState : enrolState;
  return (
    <>
      <p className="muted">Scan the code with your authenticator app, then enter the 6-digit code it shows.</p>
      {enrolState.qrCode && (
        // eslint-disable-next-line @next/next/no-img-element -- inline SVG data URL from Supabase
        <img src={enrolState.qrCode} alt="QR code for your authenticator app" width={180} height={180} style={{ background: '#fff', padding: 8, borderRadius: 8 }} />
      )}
      <details>
        <summary className="muted">Can’t scan? Enter this key instead</summary>
        <code style={{ wordBreak: 'break-all' }}>{enrolState.secret}</code>
      </details>
      <CodeForm factorId={enrolState.factorId} state={{ error: state.error }} action={verifyAction} pending={verifying} />
    </>
  );
}
