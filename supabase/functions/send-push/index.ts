// Supabase Edge Function: send-push
//
// Called by a Database Webhook on INSERT into public.notifications. Sends the
// notification to the recipient's Expo push tokens and removes dead tokens.
//
// Security:
//  * Only accepts requests carrying the shared secret header `x-webhook-secret`
//    (set the same value as PUSH_WEBHOOK_SECRET and in the webhook's headers).
//  * Deploy with --no-verify-jwt (the webhook is not a signed-in user); the secret
//    check above replaces JWT verification.
//  * Uses the service role only to read push tokens for the given user.
//
// Deploy:  supabase functions deploy send-push --no-verify-jwt
// Secrets: supabase secrets set PUSH_WEBHOOK_SECRET=<random> [EXPO_ACCESS_TOKEN=<optional>]

import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildMessages, deadTokens, parseWebhook } from '../_shared/push.ts';
import { json, timingSafeEqual } from '../_shared/security.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || !timingSafeEqual(req.headers.get('x-webhook-secret') ?? '', secret)) return json({ error: 'unauthorized' }, 401);

  const record = parseWebhook(await req.json().catch(() => null));
  if (!record) return json({ error: 'invalid_payload' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data: rows, error } = await admin.from('push_tokens').select('token').eq('user_id', record.user_id);
  if (error) return json({ error: 'token_lookup_failed' }, 500);
  const tokens = (rows ?? []).map((r: { token: string }) => r.token);
  if (tokens.length === 0) return json({ sent: 0 });

  const messages = buildMessages(record, tokens);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (expoToken) headers.Authorization = `Bearer ${expoToken}`;

  const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
  if (!res.ok) return json({ error: 'expo_push_failed', status: res.status }, 502);
  const tickets = ((await res.json()) as { data?: { status: string; details?: { error?: string } }[] }).data ?? [];

  const dead = deadTokens(messages, tickets);
  if (dead.length) await admin.from('push_tokens').delete().in('token', dead);
  return json({ sent: messages.length, removed: dead.length });
});
