import { timingSafeEqual } from './security.ts';

/**
 * Minimal Stripe helpers (no SDK): webhook signature verification and
 * form-encoded REST calls. Secret keys come only from Edge Function secrets.
 */

const enc = new TextEncoder();

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

export type SignatureResult = { ok: true } | { ok: false; reason: 'missing_header' | 'bad_header' | 'timestamp_out_of_range' | 'no_matching_signature' };

/**
 * Verifies a `Stripe-Signature` header ("t=...,v1=...,v1=...") against the raw request body.
 * See https://docs.stripe.com/webhooks#verify-manually. Tolerance defaults to 5 minutes.
 */
export async function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): Promise<SignatureResult> {
  if (!header) return { ok: false, reason: 'missing_header' };
  let t: number | null = null;
  const v1: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=', 2).map((s) => s?.trim());
    if (k === 't' && v && /^\d+$/.test(v)) t = Number(v);
    if (k === 'v1' && v && /^[0-9a-f]{64}$/.test(v)) v1.push(v);
  }
  if (t === null || v1.length === 0) return { ok: false, reason: 'bad_header' };
  if (Math.abs(nowSeconds - t) > toleranceSeconds) return { ok: false, reason: 'timestamp_out_of_range' };
  const expected = await hmacSha256Hex(secret, `${t}.${rawBody}`);
  return v1.some((s) => timingSafeEqual(s, expected)) ? { ok: true } : { ok: false, reason: 'no_matching_signature' };
}

/** For tests and local tooling: builds a valid header for a payload. */
export async function signStripePayload(rawBody: string, secret: string, t: number): Promise<string> {
  return `t=${t},v1=${await hmacSha256Hex(secret, `${t}.${rawBody}`)}`;
}

type Param = string | number | boolean | null | undefined | Param[] | { [k: string]: Param };

/** Stripe-style form encoding: {metadata: {a: 1}, list: ['x']} -> "metadata[a]=1&list[0]=x". */
export function formEncode(params: Record<string, Param>): string {
  const out: string[] = [];
  const walk = (prefix: string, v: Param) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => walk(`${prefix}[${i}]`, x));
    else if (typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(`${prefix}[${k}]`, x));
    else out.push(`${encodeURIComponent(prefix)}=${encodeURIComponent(String(v))}`);
  };
  Object.entries(params).forEach(([k, v]) => walk(k, v));
  return out.join('&');
}

export class StripeError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) {
    super(message);
  }
}

/** POST/GET to the Stripe API with an idempotency key for writes. */
export async function stripeRequest<T>(
  secretKey: string,
  method: 'GET' | 'POST',
  path: string,
  params: Record<string, Param> = {},
  idempotencyKey?: string,
): Promise<T> {
  const body = method === 'POST' ? formEncode(params) : undefined;
  const qs = method === 'GET' && Object.keys(params).length ? `?${formEncode(params)}` : '';
  const res = await fetch(`https://api.stripe.com/v1${path}${qs}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Stripe-Version': '2024-06-20',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new StripeError(res.status, data?.error?.code, data?.error?.message ?? 'stripe_error');
  return data as T;
}

/** Maps a PaymentIntent status / event to our payments.status enum. */
export function paymentStatusFromEvent(type: string, intentStatus?: string): string | null {
  if (type === 'charge.refunded') return 'refunded';
  if (!type.startsWith('payment_intent.')) return null;
  const allowed = ['requires_payment_method', 'requires_confirmation', 'requires_action', 'processing', 'succeeded', 'canceled'];
  if (type === 'payment_intent.payment_failed') return 'requires_payment_method';
  return intentStatus && allowed.includes(intentStatus) ? intentStatus : null;
}
