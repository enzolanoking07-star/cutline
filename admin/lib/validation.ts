/** Shared input checks for admin actions (the database validates again). */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const BARBER_STATUSES = ['pending_review', 'active', 'suspended'] as const;
export const REPORT_STATUSES = ['open', 'reviewing', 'resolved', 'dismissed'] as const;
export const BOOKING_STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled_by_customer', 'cancelled_by_barber', 'completed', 'no_show'] as const;

export function readId(form: FormData, key = 'id'): string {
  const v = String(form.get(key) ?? '');
  if (!UUID_RE.test(v)) throw new ActionInputError('Invalid id.');
  return v;
}

export function readReason(form: FormData, required: boolean, key = 'reason'): string | null {
  const v = String(form.get(key) ?? '').trim();
  if (!v) {
    if (required) throw new ActionInputError('Please give a short reason. It is stored in the audit log.');
    return null;
  }
  if (v.length > 500) throw new ActionInputError('Keep the reason under 500 characters.');
  return v;
}

export function readEnum<T extends string>(form: FormData, key: string, allowed: readonly T[]): T {
  const v = String(form.get(key) ?? '');
  if (!(allowed as readonly string[]).includes(v)) throw new ActionInputError('Invalid choice.');
  return v as T;
}

/** Sanitises a ?q= search string. */
export function cleanQuery(q: string | string[] | undefined): string | null {
  const v = (Array.isArray(q) ? q[0] : q)?.trim() ?? '';
  return v ? v.slice(0, 100) : null;
}

export function pageNumber(p: string | string[] | undefined): number {
  const n = Number(Array.isArray(p) ? p[0] : p);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
}

export function pick<T extends string>(v: string | string[] | undefined, allowed: readonly T[]): T | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s && (allowed as readonly string[]).includes(s) ? (s as T) : null;
}

export class ActionInputError extends Error {}

const DB_ERRORS: Record<string, string> = {
  forbidden: 'You are not allowed to do that.',
  not_found: 'This item no longer exists.',
  reason_required: 'Please give a short reason. It is stored in the audit log.',
  barber_incomplete: 'This barber has no active services yet, so the profile cannot go live.',
  invalid_input: 'Please check your input.',
};

/** Maps database error messages to readable text; never leaks internals. */
export function dbErrorMessage(message: string | undefined): string {
  return (message && DB_ERRORS[message]) || 'Something went wrong. Please try again.';
}

/** A 6-digit TOTP code from an authenticator app (spaces allowed while typing). */
export function readTotpCode(form: FormData, key = 'code'): string | null {
  const v = String(form.get(key) ?? '').replace(/\s+/g, '');
  return /^\d{6}$/.test(v) ? v : null;
}

/**
 * Supabase returns the TOTP QR code as "data:image/svg+xml;utf-8,<svg …>" with raw markup,
 * which some browsers refuse. Re-encode it; anything that is not an SVG data URL is dropped.
 */
export function qrDataUrl(value: string): string | undefined {
  const m = /^data:image\/svg\+xml(?:;[\w=-]+)*,([\s\S]*)$/.exec(value);
  if (!m) return undefined;
  const decoded = m[1].startsWith('<') ? m[1] : decodeURIComponent(m[1]);
  // Supabase's QR code starts with an XML declaration and a generator comment before <svg>.
  const raw = decoded.replace(/^\s*(<\?xml[^>]*\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|\s)*/i, '');
  if (!raw.startsWith('<svg') || /<script|<foreignObject|\son\w+\s*=|javascript:/i.test(raw)) return undefined;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
}
