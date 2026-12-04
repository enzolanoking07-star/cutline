import assert from 'node:assert/strict';
import { applicationFeeMinor } from './fees.ts';
import { formEncode, paymentStatusFromEvent, signStripePayload, verifyStripeSignature } from './stripe.ts';
import { appRedirect, base64url, buildAuthorizeUrl, hashSubject, pkceChallenge, randomToken } from './oidc.ts';

Deno.test('application fee is 15%, integer, rounded half up', () => {
  assert.equal(applicationFeeMinor(35000), 5250);
  assert.equal(applicationFeeMinor(19900), 2985);
  assert.equal(applicationFeeMinor(10), 2); // 1.5 -> 2
  assert.equal(applicationFeeMinor(9), 1); // 1.35 -> 1
  assert.throws(() => applicationFeeMinor(0));
  assert.throws(() => applicationFeeMinor(12.5));
});

Deno.test('stripe signature: valid, tampered, wrong secret, stale, malformed', async () => {
  const secret = 'whsec_test_123';
  const body = JSON.stringify({ id: 'evt_1', type: 'payment_intent.succeeded' });
  const t = 1_800_000_000;
  const header = await signStripePayload(body, secret, t);
  assert.deepEqual(await verifyStripeSignature(body, header, secret, t + 10), { ok: true });
  assert.deepEqual(await verifyStripeSignature(body + ' ', header, secret, t), { ok: false, reason: 'no_matching_signature' });
  assert.deepEqual(await verifyStripeSignature(body, header, 'whsec_other', t), { ok: false, reason: 'no_matching_signature' });
  assert.deepEqual(await verifyStripeSignature(body, header, secret, t + 301), { ok: false, reason: 'timestamp_out_of_range' });
  assert.deepEqual(await verifyStripeSignature(body, 'v1=abc', secret, t), { ok: false, reason: 'bad_header' });
  assert.deepEqual(await verifyStripeSignature(body, null, secret, t), { ok: false, reason: 'missing_header' });
  // multiple v1 signatures (secret rotation): any match passes
  const rotated = `${header},v1=${'0'.repeat(64)}`;
  assert.deepEqual(await verifyStripeSignature(body, rotated, secret, t), { ok: true });
});

Deno.test('stripe form encoding handles nesting and escaping', () => {
  assert.equal(
    formEncode({ amount: 35000, currency: 'sek', metadata: { booking_id: 'b 1' }, transfer_data: { destination: 'acct_1' }, payment_method_types: ['card'], skip: undefined }),
    'amount=35000&currency=sek&metadata%5Bbooking_id%5D=b%201&transfer_data%5Bdestination%5D=acct_1&payment_method_types%5B0%5D=card',
  );
});

Deno.test('payment status mapping', () => {
  assert.equal(paymentStatusFromEvent('payment_intent.succeeded', 'succeeded'), 'succeeded');
  assert.equal(paymentStatusFromEvent('payment_intent.payment_failed', 'requires_payment_method'), 'requires_payment_method');
  assert.equal(paymentStatusFromEvent('charge.refunded'), 'refunded');
  assert.equal(paymentStatusFromEvent('payment_intent.succeeded', 'weird'), null);
  assert.equal(paymentStatusFromEvent('customer.created'), null);
});

Deno.test('PKCE S256 matches RFC 7636 appendix B', async () => {
  assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  assert.equal(base64url(new Uint8Array([251, 255])), '-_8');
  const a = randomToken();
  assert.equal(a.length, 43);
  assert.notEqual(a, randomToken());
});

Deno.test('authorize URL has PKCE, nonce, state and only https', () => {
  const url = new URL(buildAuthorizeUrl({
    authorizationEndpoint: 'https://cutline.criipto.id/oauth2/authorize',
    clientId: 'urn:my:application:identifier:123',
    redirectUri: 'https://xyz.supabase.co/functions/v1/bankid-callback',
    state: 's'.repeat(43),
    nonce: 'n'.repeat(43),
    codeChallenge: 'c'.repeat(43),
    acrValues: 'urn:grn:authn:se:bankid:same-device',
  }));
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('scope'), 'openid');
  assert.equal(url.searchParams.get('acr_values'), 'urn:grn:authn:se:bankid:same-device');
  assert.throws(() => buildAuthorizeUrl({ authorizationEndpoint: 'http://evil.example/authorize', clientId: 'x', redirectUri: 'x', state: 'x', nonce: 'x', codeChallenge: 'x' }));
});

Deno.test('subject hash is keyed, stable and not the subject', async () => {
  const pepper = 'p'.repeat(32);
  const h1 = await hashSubject('https://idp', '198001011234', pepper);
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.equal(h1, await hashSubject('https://idp', '198001011234', pepper));
  assert.notEqual(h1, await hashSubject('https://idp', '198001011234', 'q'.repeat(32)));
  assert.ok(!h1.includes('198001011234'));
  await assert.rejects(hashSubject('i', 's', 'short'));
  assert.equal(appRedirect('cutline://verify', 'error', 'expired'), 'cutline://verify?result=error&reason=expired');
});
