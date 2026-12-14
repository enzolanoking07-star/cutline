/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { assertPublicKey } from '../src/lib/supabaseKey';
import { DataSourceError } from '../src/services/dataSource';
import { toDataSourceError } from '../src/services/errors';
import { localDay, mapBarber, mapBooking, type BarberRow, type BookingRow } from '../src/services/supabase/rows';
import { createSupabaseDataSource } from '../src/services/supabase/supabaseDataSource';

/**
 * A tiny fake of the Supabase client: records calls and returns canned responses.
 * Verifies that the app sends the right RPC arguments and maps rows/errors correctly.
 */
type Res = { data: unknown; error: unknown };
function fakeClient(handlers: { rpc?: Record<string, (args: any) => Res>; from?: Record<string, Res> }) {
  const calls: { kind: string; name: string; args?: any; chain: string[] }[] = [];
  const builder = (table: string) => {
    const chain: string[] = [];
    const b: any = new Proxy({}, {
      get(_t, prop: string) {
        if (prop === 'then') {
          calls.push({ kind: 'from', name: table, chain });
          const res = handlers.from?.[table] ?? { data: [], error: null };
          return (ok: (r: Res) => unknown) => Promise.resolve(res).then(ok);
        }
        return (...a: unknown[]) => { chain.push(`${prop}(${JSON.stringify(a)})`); return b; };
      },
    });
    return b;
  };
  const client = {
    rpc: (name: string, args: any) => {
      calls.push({ kind: 'rpc', name, args, chain: [] });
      const h = handlers.rpc?.[name];
      return Promise.resolve(h ? h(args) : { data: null, error: null });
    },
    from: (t: string) => builder(t),
    auth: {
      getUser: async () => ({ data: { user: null }, error: { message: 'no session' } }),
      getSession: async () => ({ data: { session: null }, error: null }),
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const barberRow = (id: string, extra: Partial<BarberRow> = {}): BarberRow => ({
  id, profile_id: 'p-' + id, display_name: 'Barber ' + id, bio: '', years_experience: 3, specialties: ['Fades'],
  address: 'Gatan 1', area: 'Södermalm', city: 'Stockholm', latitude: 59.3, longitude: 18.07, avatar_url: null,
  cover_url: null, is_verified: true, rating_average: '4.80', rating_count: 12, profile_views: 5, created_at: '2026-01-01T00:00:00Z',
  barber_services: [
    { id: 's2', barber_id: id, name: 'Beard', description: null, duration_minutes: 20, price_minor: 15000, is_active: true, sort_order: 2 },
    { id: 's1', barber_id: id, name: 'Cut', description: 'Wash & cut', duration_minutes: 45, price_minor: 30000, is_active: true, sort_order: 1 },
    { id: 's0', barber_id: id, name: 'Old', description: null, duration_minutes: 30, price_minor: 10000, is_active: false, sort_order: 0 },
  ],
  barber_portfolio: [], availability: [{ weekday: 1, start_time: '09:00:00', end_time: '18:00:00' }],
  ...extra,
});

const here = { latitude: 59.33, longitude: 18.06 };

test('mapBarber converts numeric strings, sorts services and trims times', () => {
  const b = mapBarber(barberRow('b1'));
  assert.equal(b.ratingAverage, 4.8);
  assert.deepEqual(b.services.map((s) => s.name), ['Old', 'Cut', 'Beard']);
  assert.equal(b.services[1].priceMinor, 30000);
  assert.deepEqual(b.workingHours, [{ weekday: 1, start: '09:00', end: '18:00' }]);
  assert.equal(b.avatarUrl, '');
});

test('searchBarbers sends filters to the RPC and keeps the server ranking order', async () => {
  const { client, calls } = fakeClient({
    rpc: {
      search_barbers: () => ({
        data: [
          { barber_id: 'b2', distance_km: 0.8, from_price_minor: 15000, fair_rating: 4.7, next_available: null, is_new: true, score: 0.9 },
          { barber_id: 'b1', distance_km: 2.5, from_price_minor: 15000, fair_rating: 4.6, next_available: '2026-12-05T09:00:00Z', is_new: false, score: 0.8 },
        ],
        error: null,
      }),
    },
    from: { barbers: { data: [barberRow('b1'), barberRow('b2')], error: null } },
  });
  const ds = createSupabaseDataSource(client, { getUserLocation: () => here });
  const { items: list, total } = await ds.searchBarbers({ query: '  fade ', maxPriceMinor: 20000, availableToday: true, clientele: 'women', sort: 'distance' });
  assert.equal(total, 2);

  assert.deepEqual(list.map((b) => b.id), ['b2', 'b1']);
  assert.equal(list[0].isNew, true);
  assert.equal(list[0].nextAvailable, undefined);
  assert.equal(list[1].distanceKm, 2.5);
  assert.ok(list[0].services.every((s) => s.isActive), 'inactive services hidden from listings');

  const rpc = calls.find((c) => c.name === 'search_barbers')!;
  assert.deepEqual(rpc.args, {
    p_lat: 59.33, p_lng: 18.06, p_query: 'fade', p_max_price_minor: 20000, p_min_rating: null,
    p_max_distance_km: null, p_available_today: true, p_sort: 'distance', p_limit: 20, p_offset: 0, p_clientele: 'women',
  });
  assert.ok(calls.find((c) => c.name === 'barbers')!.chain.some((c) => c.startsWith('in(')));
});

test('searchBarbers with no matches does not query barbers', async () => {
  const { client, calls } = fakeClient({ rpc: { search_barbers: () => ({ data: [], error: null }) } });
  const res = await createSupabaseDataSource(client, { getUserLocation: () => here }).searchBarbers({});
  assert.deepEqual(res, { items: [], total: 0 });
  assert.equal(calls.filter((c) => c.kind === 'from').length, 0);
});

test('getSlots sends the LOCAL calendar day, not the UTC date', async () => {
  const { client, calls } = fakeClient({ rpc: { get_available_slots: () => ({ data: [], error: null }) } });
  const lateEvening = new Date(2026, 11, 24, 23, 30); // 24 Dec local
  await createSupabaseDataSource(client, { getUserLocation: () => here }).getSlots('b1', 's1', lateEvening);
  assert.deepEqual(calls[0].args, { p_service_id: 's1', p_day: '2026-12-24' });
  assert.equal(localDay(new Date(2026, 0, 5)), '2026-01-05');
});

test('createBooking maps server rule violations to friendly DataSourceErrors', async () => {
  const { client } = fakeClient({ rpc: { create_booking: () => ({ data: null, error: { message: 'slot_unavailable', code: 'P0001' } }) } });
  const ds = createSupabaseDataSource(client, { getUserLocation: () => here });
  await assert.rejects(
    ds.createBooking({ barberId: 'b1', serviceId: 's1', startsAt: '2026-12-10T10:00:00Z' }),
    (e: unknown) => e instanceof DataSourceError && e.code === 'slot_unavailable' && /precis bokad/.test(e.message),
  );
});

test('updates that RLS silently filters out are reported as forbidden', async () => {
  const { client } = fakeClient({ from: { barbers: { data: null, error: null } } });
  const ds = createSupabaseDataSource(client, { getUserLocation: () => here });
  await assert.rejects(ds.updateBarberProfile('someone-else', { bio: 'x' }), (e: unknown) => e instanceof DataSourceError && e.code === 'forbidden');
});

test('customer actions require a signed-in user', async () => {
  const { client } = fakeClient({});
  await assert.rejects(
    createSupabaseDataSource(client, { getUserLocation: () => here }).getMyProfile(),
    (e: unknown) => e instanceof DataSourceError && e.code === 'not_authenticated',
  );
});

test('error mapping covers Postgres permission and unknown errors', () => {
  assert.equal(toDataSourceError({ code: '42501', message: 'permission denied for table bookings' }).code, 'forbidden');
  assert.equal(toDataSourceError({ message: 'too_many_pending' }).code, 'forbidden');
  const unknown = toDataSourceError({ message: 'relation "x" does not exist' });
  assert.equal(unknown.code, 'unknown');
  assert.ok(!unknown.message.includes('relation'), 'raw database errors must not be shown to users');
});

test('secret keys are rejected from the app bundle', () => {
  const jwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;
  assert.doesNotThrow(() => assertPublicKey(jwt({ role: 'anon' })));
  assert.doesNotThrow(() => assertPublicKey('sb_publishable_abc123'));
  assert.throws(() => assertPublicKey(jwt({ role: 'service_role' })), /SERVICE ROLE/);
  assert.throws(() => assertPublicKey('sb_secret_abc123'), /SECRET/);
});

test('signed-out users have no session context and cannot list their bookings', async () => {
  const { client, calls } = fakeClient({});
  const ds = createSupabaseDataSource(client, { getUserLocation: () => here });
  assert.equal(await ds.getMyContext(), null);
  assert.equal(calls.length, 0);
  await assert.rejects(ds.getMyBookings(), (e: unknown) => e instanceof DataSourceError && e.code === 'not_authenticated');
});

test('bookings of deleted customers and joined barber names map safely', () => {
  const row: BookingRow = {
    id: 'bk1', barber_id: 'b1', customer_id: null, service_id: 's1', service_name: 'Cut', price_minor: 30000,
    duration_minutes: 45, starts_at: '2026-12-10T10:00:00Z', ends_at: '2026-12-10T10:45:00Z', status: 'completed',
    note: null, created_at: '2026-12-01T10:00:00Z', customer: null, barber: { display_name: 'Adam', avatar_url: null },
  };
  const b = mapBooking(row);
  assert.equal(b.customerName, 'Raderat konto');
  assert.equal(b.barberName, 'Adam');
  assert.equal(b.barberAvatarUrl, undefined);
});

test('unique violations (e.g. a second barber profile) map to invalid_input', () => {
  assert.equal(toDataSourceError({ code: '23505', message: 'duplicate key value' }).code, 'invalid_input');
});
