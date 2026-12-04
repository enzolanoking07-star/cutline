'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export interface LoginState {
  error?: string;
  /** Echoed back so the field keeps its value after a failed attempt. */
  email?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!EMAIL_RE.test(email) || email.length > 254 || !password || password.length > 128) {
    return { error: 'Enter your email and password.', email: email.slice(0, 254) };
  }
  const db = await createClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) return { error: 'Wrong email or password.', email };

  // Only admins may use this app (profiles.role, checked in the database). Admin rights
  // themselves need a second factor: the next step is /mfa (enrol or enter a code).
  const { data: hasRole } = await db.rpc('has_admin_role');
  if (hasRole !== true) {
    await db.auth.signOut();
    return { error: 'This account does not have admin access.', email };
  }
  redirect('/mfa');
}
