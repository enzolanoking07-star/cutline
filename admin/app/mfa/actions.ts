'use server';

import { redirect } from 'next/navigation';
import { requireAdminRole } from '@/lib/dal';
import { createClient } from '@/lib/supabase/server';
import { qrDataUrl, readTotpCode, UUID_RE } from '@/lib/validation';

export interface MfaState {
  error?: string;
  /** Set after enrolment starts: the new factor and how to add it to an authenticator app. */
  factorId?: string;
  qrCode?: string;
  secret?: string;
}

/** Starts TOTP enrolment (removing any earlier unfinished one). */
export async function startEnrollment(_: MfaState): Promise<MfaState> {
  await requireAdminRole();
  const db = await createClient();
  const { data: factors } = await db.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === 'totp' && f.status !== 'verified') await db.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Cutline admin ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data || data.type !== 'totp') return { error: 'Could not start set-up. Check that TOTP MFA is enabled in Supabase Auth.' };
  const qr = qrDataUrl(data.totp.qr_code);
  return { factorId: data.id, qrCode: qr, secret: data.totp.secret };
}

/** Verifies a code for an enrolled (or just-enrolled) factor; success upgrades the session to aal2. */
export async function verifyCode(prev: MfaState, form: FormData): Promise<MfaState> {
  await requireAdminRole();
  const factorId = String(form.get('factorId') ?? '');
  const code = readTotpCode(form);
  if (!UUID_RE.test(factorId)) return { ...prev, error: 'Start again.' };
  if (!code) return { ...prev, error: 'Enter the 6-digit code from your authenticator app.' };
  const db = await createClient();
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { ...prev, error: 'That code did not work. Wait for a new one and try again.' };
  redirect('/');
}
