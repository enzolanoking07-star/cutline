// Supabase Edge Function: stripe-create-payment-intent
//
// Creates (or returns) the PaymentIntent for a customer's confirmed booking.
// The amount is read from the booking in the database (never from the client) and
// Cutline's 15% commission is taken as application_fee_amount on a destination charge
// to the barber's Connect account. The app confirms the payment with Stripe's
// PaymentSheet; card data goes straight to Stripe. Status changes arrive by webhook.
//
// Secrets: STRIPE_SECRET_KEY. Without it the function answers 503 payments_not_configured.
// Deploy: supabase functions deploy stripe-create-payment-intent

import { applicationFeeMinor, MIN_CHARGE_SEK_MINOR } from '../_shared/fees.ts';
import { cors, getCaller, reply, serviceClient, supabaseEnv } from '../_shared/http.ts';
import { StripeError, stripeRequest } from '../_shared/stripe.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!stripeKey) return reply(503, { error: 'payments_not_configured' });
  const env = supabaseEnv();
  if (!env) return reply(500, { error: 'server_misconfigured' });

  const user = await getCaller(req, env);
  if (!user) return reply(401, { error: 'not_authenticated' });

  const body = await req.json().catch(() => null);
  const bookingId = body?.bookingId;
  if (typeof bookingId !== 'string' || !UUID.test(bookingId)) return reply(400, { error: 'invalid_input' });

  const admin = serviceClient(env);
  const { data: booking } = await admin
    .from('bookings')
    .select('id, customer_id, barber_id, status, price_minor, starts_at')
    .eq('id', bookingId)
    .maybeSingle();
  if (!booking || booking.customer_id !== user.id) return reply(404, { error: 'not_found' });
  if (booking.status !== 'confirmed') return reply(409, { error: 'booking_not_payable' });
  if (booking.price_minor < MIN_CHARGE_SEK_MINOR) return reply(409, { error: 'booking_not_payable' });

  const { data: account } = await admin
    .from('barber_payment_accounts')
    .select('stripe_account_id, charges_enabled')
    .eq('barber_id', booking.barber_id)
    .maybeSingle();
  if (!account?.charges_enabled) return reply(409, { error: 'barber_cannot_accept_cards' });

  const { data: existing } = await admin.from('payments').select('stripe_payment_intent_id, status').eq('booking_id', booking.id).maybeSingle();
  if (existing?.status === 'succeeded') return reply(409, { error: 'already_paid' });

  try {
    const fee = applicationFeeMinor(booking.price_minor);
    const intent = existing
      ? await stripeRequest<{ id: string; client_secret: string; status: string }>(stripeKey, 'GET', `/payment_intents/${existing.stripe_payment_intent_id}`)
      : await stripeRequest<{ id: string; client_secret: string; status: string }>(
          stripeKey,
          'POST',
          '/payment_intents',
          {
            amount: booking.price_minor,
            currency: 'sek',
            application_fee_amount: fee,
            transfer_data: { destination: account.stripe_account_id },
            automatic_payment_methods: { enabled: true },
            metadata: { booking_id: booking.id },
            description: 'Cutline booking',
          },
          `booking-pi-${booking.id}`,
        );
    if (!existing) {
      const { error } = await admin.from('payments').insert({
        booking_id: booking.id,
        stripe_payment_intent_id: intent.id,
        amount_minor: booking.price_minor,
        application_fee_minor: fee,
      });
      if (error) throw error;
    }
    return reply(200, { clientSecret: intent.client_secret, amountMinor: booking.price_minor, feeMinor: fee });
  } catch (e) {
    console.error('payment intent failed', e instanceof StripeError ? `${e.status} ${e.code} ${e.message}` : e);
    return reply(502, { error: 'payments_unavailable' });
  }
});
