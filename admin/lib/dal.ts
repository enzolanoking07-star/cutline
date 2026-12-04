import 'server-only';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import { supabaseEnv } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
}

/**
 * Server-side admin gate for pages and actions. Verifies the JWT with Supabase
 * (getClaims), requires a second factor (aal2) and asks the database whether this
 * user is an admin. The database functions check is_admin() (which also requires
 * aal2) again on every call, so this is defence in depth.
 */
export const requireAdmin = cache(async (): Promise<AdminUser> => {
  await connection();
  if (!supabaseEnv()) redirect('/login');
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) redirect('/login');
  if (data?.claims?.aal !== 'aal2') redirect('/mfa');
  const { data: isAdmin, error } = await supabase.rpc('is_admin');
  if (error || isAdmin !== true) redirect('/login?error=not_admin');
  const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', sub).single();
  return { id: sub, email: String(data?.claims?.email ?? ''), name: profile?.full_name ?? 'Admin' };
});

/**
 * Gate for the MFA step: signed in with a password and holds the admin role, but
 * has not passed the second factor yet. Grants no admin rights by itself.
 */
export const requireAdminRole = cache(async (): Promise<{ id: string; email: string }> => {
  await connection();
  if (!supabaseEnv()) redirect('/login');
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) redirect('/login');
  const { data: hasRole } = await supabase.rpc('has_admin_role');
  if (hasRole !== true) redirect('/login?error=not_admin');
  return { id: sub, email: String(data?.claims?.email ?? '') };
});

/** Supabase client for an admin page or action, after the admin check. */
export async function adminClient() {
  await requireAdmin();
  return createClient();
}
