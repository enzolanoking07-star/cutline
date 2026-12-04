/**
 * OpenID Connect helpers for BankID through an authorised identity provider
 * (e.g. Criipto, Signicat, ZignSec). Authorization Code flow with PKCE.
 */

const enc = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Cryptographically random URL-safe string (default 32 bytes -> 43 chars). */
export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** RFC 7636 S256 code challenge. */
export async function pkceChallenge(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
}

export interface AuthorizeParams {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  /** Provider-specific login method, e.g. "urn:grn:authn:se:bankid:same-device" (Criipto). */
  acrValues?: string;
  uiLocales?: string;
}

export function buildAuthorizeUrl(p: AuthorizeParams): string {
  const u = new URL(p.authorizationEndpoint);
  if (u.protocol !== 'https:') throw new Error('authorization endpoint must be https');
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', p.clientId);
  u.searchParams.set('redirect_uri', p.redirectUri);
  u.searchParams.set('scope', 'openid');
  u.searchParams.set('state', p.state);
  u.searchParams.set('nonce', p.nonce);
  u.searchParams.set('code_challenge', p.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  if (p.acrValues) u.searchParams.set('acr_values', p.acrValues);
  if (p.uiLocales) u.searchParams.set('ui_locales', p.uiLocales);
  return u.toString();
}

/**
 * Keyed hash of the provider's subject id. Lets us detect one person verifying many
 * accounts without storing the subject itself (which can be derived from the
 * personal identity number).
 */
export async function hashSubject(issuer: string, sub: string, pepper: string): Promise<string> {
  if (pepper.length < 32) throw new Error('pepper too short');
  const key = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${issuer}|${sub}`)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Only same-origin redirects into the app are allowed after verification. */
export function appRedirect(base: string, result: 'success' | 'error', reason?: string): string {
  const u = new URL(base);
  u.searchParams.set('result', result);
  if (reason) u.searchParams.set('reason', reason);
  return u.toString();
}
