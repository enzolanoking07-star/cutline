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

  // Only admins may use this app. Checked in the database (profiles.role via is_admin()).
  const { data: isAdmin } = await db.rpc('is_admin');
  if (isAdmin !== true) {
    await db.auth.signOut();
    return { error: 'This account does not have admin access.', email };
  }
  redirect('/');
}
