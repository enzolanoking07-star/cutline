// Supabase Edge Function: bankid-callback
//
// OIDC redirect target for BankID verification. Exchanges the code (with the PKCE
// verifier and client secret), verifies the ID token (signature via the provider's
// JWKS, issuer, audience, expiry, nonce), and records ONLY that the user is verified:
// provider name + keyed hash of the subject. The personal identity number, name and
// other claims are discarded. Then redirects back into the app.
//
// Deploy with --no-verify-jwt (the browser arrives from the identity provider without a
// Supabase JWT; the one-time state ties the request to the user who started it):
//   supabase functions deploy bankid-callback --no-verify-jwt

import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.9.6';
import { serviceClient, supabaseEnv } from '../_shared/http.ts';
import { appRedirect, hashSubject } from '../_shared/oidc.ts';

const STATE_TTL_MS = 10 * 60 * 1000;

const back = (base: string, result: 'success' | 'error', reason?: string) =>
  new Response(null, { status: 302, headers: { Location: appRedirect(base, result, reason), 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  const issuer = Deno.env.get('BANKID_ISSUER')?.replace(/\/$/, '');
  const clientId = Deno.env.get('BANKID_CLIENT_ID');
  const clientSecret = Deno.env.get('BANKID_CLIENT_SECRET');
  const redirectUri = Deno.env.get('BANKID_REDIRECT_URI');
  const pepper = Deno.env.get('BANKID_SUBJECT_PEPPER');
  const appBase = Deno.env.get('BANKID_APP_REDIRECT');
  const env = supabaseEnv();
  if (!issuer || !clientId || !clientSecret || !redirectUri || !pepper || !appBase || !env) {
    return new Response('BankID is not configured', { status: 503 });
  }
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 });

  const params = new URL(req.url).searchParams;
  const state = params.get('state');
  const code = params.get('code');
  if (params.get('error')) return back(appBase, 'error', 'cancelled');
  if (!state || !code || state.length > 128 || code.length > 2048) return back(appBase, 'error', 'invalid_request');

  const db = serviceClient(env);
  // Single use: mark the state as used in the same statement that reads it.
  const { data: session } = await db
    .from('bankid_sessions')
    .update({ used_at: new Date().toISOString() })
    .eq('state', state)
    .is('used_at', null)
    .select('user_id, nonce, code_verifier, created_at')
    .maybeSingle();
  if (!session || Date.now() - new Date(session.created_at).getTime() > STATE_TTL_MS) return back(appBase, 'error', 'expired');

  try {
    const discovery = await fetch(`${issuer}/.well-known/openid-configuration`).then((r) => r.json());
    if (discovery.issuer?.replace(/\/$/, '') !== issuer) throw new Error('issuer mismatch');
    const tokenRes = await fetch(discovery.token_endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${btoa(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`)}`,
      },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: session.code_verifier }),
    });
    if (!tokenRes.ok) throw new Error(`token endpoint ${tokenRes.status}`);
    const { id_token } = await tokenRes.json();
    if (typeof id_token !== 'string') throw new Error('no id_token');

    const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri));
    const { payload } = await jwtVerify(id_token, jwks, { issuer: discovery.issuer, audience: clientId, maxTokenAge: '10m' });
    if (payload.nonce !== session.nonce || typeof payload.sub !== 'string') throw new Error('nonce/sub mismatch');

    const subjectHash = await hashSubject(issuer, payload.sub, pepper);
    const { error } = await db.rpc('record_identity_verification', { p_user_id: session.user_id, p_provider: new URL(issuer).hostname.split('.').slice(-2).join('.'), p_subject_hash: subjectHash });
    if (error) throw error;
    return back(appBase, 'success');
  } catch (e) {
    console.error('bankid callback failed', e instanceof Error ? e.message : e);
    return back(appBase, 'error', 'verification_failed');
  }
});
