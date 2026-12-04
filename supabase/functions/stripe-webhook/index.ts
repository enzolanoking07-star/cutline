// Supabase Edge Function: stripe-webhook
//
// Receives Stripe events (platform + Connect), verifies the Stripe-Signature header
// against the raw body, processes each event once (stripe_events), and updates
// payment and payout-account status. Payment state in Cutline changes ONLY here.
//
// Secrets: STRIPE_WEBHOOK_SECRET (whsec_...). Deploy with --no-verify-jwt (Stripe has no
// Supabase JWT; the signature is the authentication):
//   supabase functions deploy stripe-webhook --no-verify-jwt
// Events: account.updated, payment_intent.succeeded, payment_intent.processing,
//         payment_intent.payment_failed, payment_intent.canceled, charge.refunded

import { reply, serviceClient, supabaseEnv } from '../_shared/http.ts';
import { paymentStatusFromEvent, verifyStripeSignature } from '../_shared/stripe.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  const env = supabaseEnv();
  if (!secret || !env) return reply(503, { error: 'payments_not_configured' });

  const raw = await req.text();
  if (raw.length > 512 * 1024) return reply(413, { error: 'too_large' });
  const check = await verifyStripeSignature(raw, req.headers.get('Stripe-Signature'), secret);
  if (!check.ok) return reply(400, { error: 'invalid_signature' });

  // deno-lint-ignore no-explicit-any
  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return reply(400, { error: 'invalid_json' });
  }
  if (typeof event?.id !== 'string' || typeof event?.type !== 'string') return reply(400, { error: 'invalid_event' });

  const db = serviceClient(env);
  // Idempotency: first insert wins; a duplicate delivery is acknowledged and skipped.
  const { error: dupError } = await db.from('stripe_events').insert({ event_id: event.id, type: event.type });
  if (dupError) {
    if (dupError.code === '23505') return reply(200, { received: true, duplicate: true });
    console.error('stripe_events insert failed', dupError);
    return reply(500, { error: 'storage_failed' });
  }

  const obj = event.data?.object ?? {};
  let failed = false;
  if (event.type === 'account.updated' && typeof obj.id === 'string') {
    const { error } = await db.rpc('sync_payment_account', {
      p_stripe_account_id: obj.id,
      p_charges: !!obj.charges_enabled,
      p_payouts: !!obj.payouts_enabled,
      p_details: !!obj.details_submitted,
    });
    failed = !!error;
  } else {
    const status = paymentStatusFromEvent(event.type, obj.status);
    const intentId = event.type === 'charge.refunded' ? obj.payment_intent : obj.id;
    if (status && typeof intentId === 'string') {
      const { error } = await db.from('payments').update({ status }).eq('stripe_payment_intent_id', intentId);
      failed = !!error;
    }
  }

  if (failed) {
    // Let Stripe retry: forget the event so the retry is processed.
    await db.from('stripe_events').delete().eq('event_id', event.id);
    return reply(500, { error: 'processing_failed' });
  }
  return reply(200, { received: true });
});
