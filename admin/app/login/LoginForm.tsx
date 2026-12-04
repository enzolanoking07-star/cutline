'use client';

import { useActionState } from 'react';
import { signIn, type LoginState } from './actions';

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, { error: initialError });
  return (
    <form action={action} className="card">
      <div>
        <div className="brand" style={{ padding: 0 }}>CUTLINE</div>
        <h1 style={{ marginTop: 12 }}>Admin sign in</h1>
        <p className="muted">For Cutline staff only. All actions are logged.</p>
      </div>
      <label>
        Email
        <input key={state.email ?? ''} name="email" type="email" autoComplete="username" required maxLength={254} defaultValue={state.email} />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required maxLength={128} />
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="primary" type="submit" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
