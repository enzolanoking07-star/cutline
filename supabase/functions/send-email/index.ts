// Supabase Edge Function: send-email
//
// Called by a Database Webhook on INSERT into public.notifications. Emails booking
// updates (see EMAIL_TYPES in _shared/email.ts) through Resend, unless the recipient
// switched email notifications off (account notices are always sent).
//
// Security:
//  * Only accepts requests carrying the shared secret header `x-webhook-secret`
//    (the same value as EMAIL_WEBHOOK_SECRET and in the webhook's headers).
//  * Deploy with --no-verify-jwt (the webhook is not a signed-in user); the secret
//    check above replaces JWT verification.
//  * The service role is used only to read the recipient's email address and setting.
//  * The Resend key is a function secret, never in the app. Resend's Idempotency-Key
//    (the notification id) stops a retried webhook from sending the email twice.
//
// Deploy:  supabase functions deploy send-email --no-verify-jwt
// Secrets: supabase secrets set EMAIL_WEBHOOK_SECRET=<random> RESEND_API_KEY=<re_…> \
//            EMAIL_FROM="Cutline <notiser@your-domain.se>" SITE_URL=https://your-domain.se

import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildEmail, shouldEmail } from '../_shared/email.ts';
import { parseWebhook } from '../_shared/push.ts';
import { json, timingSafeEqual } from '../_shared/security.ts';

const RESEND_URL = 'https://api.resend.com/emails';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const secret = Deno.env.get('EMAIL_WEBHOOK_SECRET');
  if (!secret || !timingSafeEqual(req.headers.get('x-webhook-secret') ?? '', secret)) return json({ error: 'unauthorized' }, 401);

  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM');
  if (!resendKey || !from) return json({ error: 'email_not_configured' }, 503);

  const record = parseWebhook(await req.json().catch(() => null));
  if (!record) return json({ error: 'invalid_payload' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data: profile, error } = await admin
    .from('profiles')
    .select('full_name, email_notifications')
    .eq('id', record.user_id)
    .maybeSingle();
  if (error) return json({ error: 'profile_lookup_failed' }, 500);
  if (!profile) return json({ sent: 0, reason: 'no_profile' });
  if (!shouldEmail(record.type, profile.email_notifications)) return json({ sent: 0, reason: 'not_emailed' });

  const { data: userData, error: userError } = await admin.auth.admin.getUserById(record.user_id);
  const to = userData?.user?.email;
  if (userError || !to) return json({ sent: 0, reason: 'no_email' });

  const email = buildEmail(record, { name: profile.full_name, site: Deno.env.get('SITE_URL') });
  const res = await fetch(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `notification-${record.id}`,
    },
    body: JSON.stringify({ from, to: [to], subject: email.subject, html: email.html, text: email.text }),
  });
  if (!res.ok) {
    console.error('resend failed', res.status, await res.text().catch(() => ''));
    return json({ error: 'email_send_failed', status: res.status }, 502);
  }
  return json({ sent: 1 });
});
