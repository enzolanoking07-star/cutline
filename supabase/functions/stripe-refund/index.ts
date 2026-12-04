// Supabase Edge Function: stripe-refund
//
// Called by a Database Webhook on UPDATE of public.bookings. When a booking that was
// paid by card is cancelled or rejected, refunds the full amount (and reverses the
// transfer to the barber and Cutline's application fee). The payment row becomes
// 'refunded' when Stripe's charge.refunded event reaches stripe-webhook.
//
// Security: requires the shared secret header x-webhook-secret (REFUND_WEBHOOK_SECRET);
// deploy with --no-verify-jwt. The refund uses an idempotency key per booking, so a
// repeated webhook never refunds twice.
//
// Secrets: STRIPE_SECRET_KEY, REFUND_WEBHOOK_SECRET
// Deploy:  supabase functions deploy stripe-refund --no-verify-jwt

import { bookingToRefund } from '../_shared/refunds.ts';
import { reply, serviceClient, supabaseEnv } from '../_shared/http.ts';
import { timingSafeEqual } from '../_shared/security.ts';
import { StripeError, stripeRequest } from '../_shared/stripe.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const secret = Deno.env.get('REFUND_WEBHOOK_SECRET');
  if (!secret || !timingSafeEqual(req.headers.get('x-webhook-secret') ?? '', secret)) return reply(401, { error: 'unauthorized' });

  const bookingId = bookingToRefund(await req.json().catch(() => null));
  if (!bookingId) return reply(200, { refunded: false });

  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const env = supabaseEnv();
  if (!stripeKey || !env) return reply(503, { error: 'payments_not_configured' });

  const admin = serviceClient(env);
  const { data: payment, error } = await admin
    .from('payments')
    .select('stripe_payment_intent_id, status')
    .eq('booking_id', bookingId)
    .maybeSingle();
  if (error) return reply(500, { error: 'lookup_failed' });
  if (!payment) return reply(200, { refunded: false });

  try {
    if (payment.status === 'succeeded') {
      await stripeRequest(stripeKey, 'POST', '/refunds', {
        payment_intent: payment.stripe_payment_intent_id,
        reverse_transfer: true,
        refund_application_fee: true,
        metadata: { booking_id: bookingId, reason: 'booking_cancelled' },
      }, `booking-refund-${bookingId}`);
      return reply(200, { refunded: true });
    }
    if (!['canceled', 'refunded'].includes(payment.status)) {
      // Not paid yet: cancel the open PaymentIntent so it cannot be paid later.
      await stripeRequest(stripeKey, 'POST', `/payment_intents/${payment.stripe_payment_intent_id}/cancel`, {}, `booking-pi-cancel-${bookingId}`);
    }
    return reply(200, { refunded: false });
  } catch (e) {
    console.error('refund failed', e instanceof StripeError ? `${e.status} ${e.code} ${e.message}` : e);
    // A non-2xx answer makes the failure visible in the webhook logs; retry from there.
    return reply(502, { error: 'refund_failed' });
  }
});
