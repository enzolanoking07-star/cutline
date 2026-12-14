import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEMO_BARBER_ID, DEMO_PASSWORD } from '../src/data/mockData';
import { features } from '../src/lib/features';
import { mockAuth } from '../src/services/auth/mockAuth';
import { DataSourceError } from '../src/services/dataSource';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';
import { createSupabaseDataSource } from '../src/services/supabase/supabaseDataSource';

const isCode = (code: string) => (e: unknown) => e instanceof DataSourceError && e.code === code;

test('payments and BankID are off by default (no env flags)', () => {
  assert.deepEqual(features, { payments: false, bankid: false });
});

test('demo mode never fakes payouts or verification', async () => {
  __resetMockData();
  await mockAuth.signIn('adam@example.com', DEMO_PASSWORD);
  assert.equal(await api.getPayoutStatus(DEMO_BARBER_ID), null);
  await assert.rejects(api.startPayoutOnboarding(), isCode('not_configured'));
  await assert.rejects(api.startIdentityVerification(), isCode('not_configured'));
  await mockAuth.signOut();
  await assert.rejects(api.startIdentityVerification(), isCode('not_authenticated'));
});

function fakeDb(invoke: (fn: string) => { data: unknown; error: unknown }, row: unknown = null) {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row, error: null }) };
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'a@b.se' } }, error: null }) },
    from: () => q,
    functions: { invoke: async (fn: string) => invoke(fn) },
  } as unknown as SupabaseClient;
}
const opts = { getUserLocation: () => ({ latitude: 59.33, longitude: 18.06 }) };

test('supabase: payout status mapping and onboarding URL', async () => {
  const ds = createSupabaseDataSource(
    fakeDb((fn) => ({ data: fn === 'stripe-connect-onboarding' ? { url: 'https://connect.stripe.com/setup/e/acct_1/abc' } : null, error: null }), {
      charges_enabled: true,
      payouts_enabled: false,
      details_submitted: true,
    }),
    opts,
  );
  assert.deepEqual(await ds.getPayoutStatus('b1'), { connected: true, chargesEnabled: true, payoutsEnabled: false, detailsSubmitted: true });
  assert.equal(await ds.startPayoutOnboarding(), 'https://connect.stripe.com/setup/e/acct_1/abc');
});

test('supabase: server "not configured" and non-https URLs are handled', async () => {
  const notConfigured = createSupabaseDataSource(
    fakeDb(() => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ error: 'bankid_not_configured' }) } } })),
    opts,
  );
  await assert.rejects(notConfigured.startIdentityVerification(), isCode('not_configured'));
  const badUrl = createSupabaseDataSource(fakeDb(() => ({ data: { url: 'javascript:alert(1)' }, error: null })), opts);
  await assert.rejects(badUrl.startIdentityVerification(), isCode('unknown'));
});

test('legal links fall back to the pages on the site', async () => {
  const { sitePage } = await import('../src/lib/features');
  assert.equal(sitePage('https://cutline.nu', 'integritetspolicy'), 'https://cutline.nu/integritetspolicy');
  assert.equal(sitePage('https://cutline.nu/', 'frisorvillkor'), 'https://cutline.nu/frisorvillkor');
  assert.equal(sitePage('http://cutline.nu', 'anvandarvillkor'), '');
  assert.equal(sitePage(undefined, 'anvandarvillkor'), '');
});
