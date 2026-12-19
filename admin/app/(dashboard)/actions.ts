'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminClient } from '@/lib/dal';
import { createClient } from '@/lib/supabase/server';
import { ActionInputError, BARBER_STATUSES, dbErrorMessage, readEnum, readId, readReason } from '@/lib/validation';

export interface ActionResult {
  ok?: string;
  error?: string;
}

/**
 * Every action: re-checks admin rights (adminClient → requireAdmin), validates the
 * form, then calls a database function that checks is_admin() again and writes the
 * audit log. No service-role key is involved.
 */
async function run(fn: () => Promise<{ error: { message?: string } | null }>, ok: string, paths: string[]): Promise<ActionResult> {
  try {
    const { error } = await fn();
    if (error) return { error: dbErrorMessage(error.message) };
  } catch (e) {
    if (e instanceof ActionInputError) return { error: e.message };
    throw e; // includes Next.js redirects from requireAdmin
  }
  paths.forEach((p) => revalidatePath(p));
  return { ok };
}

export async function setBarberStatus(_: ActionResult, form: FormData): Promise<ActionResult> {
  const db = await adminClient();
  return run(
    async () => {
      const id = readId(form);
      const status = readEnum(form, 'status', BARBER_STATUSES);
      const reason = readReason(form, status === 'suspended');
      return db.rpc('admin_set_barber_status', { p_barber_id: id, p_status: status, p_reason: reason });
    },
    'Saved',
    ['/', '/barbers', `/barbers/${String(form.get('id'))}`],
  );
}

export async function setBarberVerified(_: ActionResult, form: FormData): Promise<ActionResult> {
  const db = await adminClient();
  return run(
    async () => {
      const id = readId(form);
      const verified = String(form.get('verified')) === 'true';
      return db.rpc('admin_set_barber_verified', { p_barber_id: id, p_verified: verified, p_reason: readReason(form, false) });
    },
    'Saved',
    ['/barbers', `/barbers/${String(form.get('id'))}`],
  );
}

export async function removePortfolioItem(_: ActionResult, form: FormData): Promise<ActionResult> {
  const db = await adminClient();
  return run(
    async () => db.rpc('admin_remove_portfolio_item', { p_item_id: readId(form), p_reason: readReason(form, true) }),
    'Removed',
    [`/barbers/${String(form.get('barberId'))}`],
  );
}

export async function setReviewHidden(_: ActionResult, form: FormData): Promise<ActionResult> {
  const db = await adminClient();
  return run(
    async () => {
      const hidden = String(form.get('hidden')) === 'true';
      return db.rpc('admin_set_review_hidden', { p_review_id: readId(form), p_hidden: hidden, p_reason: readReason(form, hidden) });
    },
    'Saved',
    ['/reports', `/barbers/${String(form.get('barberId'))}`],
  );
}

export async function setCutRequestRemoved(_: ActionResult, form: FormData): Promise<ActionResult> {
  const db = await adminClient();
  return run(
    async () => {
      const removed = String(form.get('removed')) === 'true';
      return db.rpc('admin_set_cut_request_removed', { p_request_id: readId(form), p_removed: removed, p_reason: readReason(form, removed) });
    },
    'Saved',
    ['/reports'],
  );
}

export async function resolveReport(_: ActionResult, form: FormData): Promise<ActionResult> {
  const db = await adminClient();
  return run(
    async () =>
      db.rpc('admin_resolve_report', {
        p_report_id: readId(form),
        p_status: readEnum(form, 'status', ['reviewing', 'resolved', 'dismissed'] as const),
        p_note: readReason(form, false),
      }),
    'Saved',
    ['/', '/reports'],
  );
}

export async function signOut() {
  const db = await createClient();
  await db.auth.signOut();
  redirect('/login');
}
