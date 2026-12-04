// Supabase Edge Function: bankid-start
//
// Starts Swedish BankID verification through an authorised OIDC identity provider
// (e.g. Criipto, Signicat). Returns the provider URL; the app opens it in the system
// browser, the user approves in the BankID app, and the provider redirects to
// bankid-callback. Cutline never sees BankID certificates or the personal number.
//
// Secrets: BANKID_ISSUER (https://<tenant>.criipto.id), BANKID_CLIENT_ID,
//          BANKID_CLIENT_SECRET, BANKID_REDIRECT_URI (this project's bankid-callback URL),
//          BANKID_SUBJECT_PEPPER (>= 32 random chars), BANKID_APP_REDIRECT (e.g. cutline://verify),
//          optional BANKID_ACR_VALUES (e.g. urn:grn:authn:se:bankid:same-device).
// Without them the function answers 503 bankid_not_configured.
// Deploy: supabase functions deploy bankid-start

import { cors, getCaller, reply, serviceClient, supabaseEnv } from '../_shared/http.ts';
import { buildAuthorizeUrl, pkceChallenge, randomToken } from '../_shared/oidc.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const issuer = Deno.env.get('BANKID_ISSUER');
  const clientId = Deno.env.get('BANKID_CLIENT_ID');
  const redirectUri = Deno.env.get('BANKID_REDIRECT_URI');
  const ready = issuer?.startsWith('https://') && clientId && redirectUri?.startsWith('https://') &&
    Deno.env.get('BANKID_CLIENT_SECRET') && (Deno.env.get('BANKID_SUBJECT_PEPPER')?.length ?? 0) >= 32 && Deno.env.get('BANKID_APP_REDIRECT');
  if (!ready) return reply(503, { error: 'bankid_not_configured' });

  const env = supabaseEnv();
  if (!env) return reply(500, { error: 'server_misconfigured' });
  const user = await getCaller(req, env);
  if (!user) return reply(401, { error: 'not_authenticated' });

  const discovery = await fetch(`${issuer!.replace(/\/$/, '')}/.well-known/openid-configuration`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!discovery?.authorization_endpoint) return reply(502, { error: 'bankid_unavailable' });

  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken(48);
  const db = serviceClient(env);
  const { error } = await db.from('bankid_sessions').insert({ state, user_id: user.id, nonce, code_verifier: verifier });
  if (error) {
    console.error('bankid_sessions insert failed', error);
    return reply(500, { error: 'server_error' });
  }

  const url = buildAuthorizeUrl({
    authorizationEndpoint: discovery.authorization_endpoint,
    clientId: clientId!,
    redirectUri: redirectUri!,
    state,
    nonce,
    codeChallenge: await pkceChallenge(verifier),
    acrValues: Deno.env.get('BANKID_ACR_VALUES') ?? undefined,
    uiLocales: 'sv',
  });
  return reply(200, { url });
});
