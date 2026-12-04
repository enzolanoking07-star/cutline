// Supabase Edge Function: stripe-connect-onboarding
//
// A barber starts (or resumes) Stripe Connect Express onboarding. Returns a one-time
// Stripe-hosted onboarding URL. The barber gives bank and identity details to Stripe,
// never to Cutline.
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_CONNECT_RETURN_URL, STRIPE_CONNECT_REFRESH_URL (https).
// Without STRIPE_SECRET_KEY the function answers 503 payments_not_configured.
// Deploy: supabase functions deploy stripe-connect-onboarding

import { cors, getCaller, reply, serviceClient, supabaseEnv } from '../_shared/http.ts';
import { StripeError, stripeRequest } from '../_shared/stripe.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const returnUrl = Deno.env.get('STRIPE_CONNECT_RETURN_URL');
  const refreshUrl = Deno.env.get('STRIPE_CONNECT_REFRESH_URL') ?? returnUrl;
  if (!stripeKey || !returnUrl?.startsWith('https://') || !refreshUrl?.startsWith('https://')) {
    return reply(503, { error: 'payments_not_configured' });
  }
  const env = supabaseEnv();
  if (!env) return reply(500, { error: 'server_misconfigured' });

  const user = await getCaller(req, env);
  if (!user) return reply(401, { error: 'not_authenticated' });

  const admin = serviceClient(env);
  const { data: barber } = await admin.from('barbers').select('id, display_name, status').eq('profile_id', user.id).maybeSingle();
  if (!barber) return reply(403, { error: 'forbidden' });
  if (barber.status === 'suspended') return reply(403, { error: 'forbidden' });

  try {
    let { data: account } = await admin.from('barber_payment_accounts').select('stripe_account_id').eq('barber_id', barber.id).maybeSingle();
    if (!account) {
      const created = await stripeRequest<{ id: string }>(
        stripeKey,
        'POST',
        '/accounts',
        {
          type: 'express',
          country: 'SE',
          email: user.email,
          business_type: 'individual',
          capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
          business_profile: { mcc: '7241', product_description: 'Barber services booked through Cutline' },
          metadata: { barber_id: barber.id },
        },
        `connect-account-${barber.id}`,
      );
      const { error } = await admin.from('barber_payment_accounts').insert({ barber_id: barber.id, stripe_account_id: created.id });
      if (error) throw error;
      account = { stripe_account_id: created.id };
    }

    const link = await stripeRequest<{ url: string }>(stripeKey, 'POST', '/account_links', {
      account: account.stripe_account_id,
      type: 'account_onboarding',
      return_url: returnUrl,
      refresh_url: refreshUrl,
    });
    return reply(200, { url: link.url });
  } catch (e) {
    console.error('onboarding failed', e instanceof StripeError ? `${e.status} ${e.code} ${e.message}` : e);
    return reply(502, { error: 'payments_unavailable' });
  }
});
