import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cancelRefundNote, paymentState } from '../src/lib/payments';
import { cardPaymentsEnabled } from '../src/lib/features';
import { mapBooking, type BookingRow } from '../src/services/supabase/rows';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';
import { mockAuth } from '../src/services/auth/mockAuth';
import { DataSourceError } from '../src/services/dataSource';
import { DEMO_PASSWORD } from '../src/data/mockData';
import type { Booking } from '../src/types/models';

const now = new Date('2026-12-10T10:00:00Z');
const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', barberId: 'x', customerId: 'c', customerName: 'C', serviceId: 's', serviceName: 'Haircut',
  priceMinor: 35000, durationMinutes: 45, startsAt: '2026-12-11T10:00:00Z', endsAt: '2026-12-11T10:45:00Z',
  status: 'confirmed', createdAt: '2026-12-01T10:00:00Z', barberAcceptsCards: true, ...over,
});

test('pay only for confirmed, upcoming bookings at barbers who take cards', () => {
  assert.equal(paymentState(booking(), true, now), 'pay');
  assert.equal(paymentState(booking(), false, now), null, 'feature off');
  assert.equal(paymentState(booking({ status: 'pending' }), true, now), null);
  assert.equal(paymentState(booking({ barberAcceptsCards: false }), true, now), null);
  assert.equal(paymentState(booking({ endsAt: '2026-12-10T09:00:00Z' }), true, now), null, 'already over');
  assert.equal(paymentState(booking({ payment: { status: 'requires_payment_method' } }), true, now), 'pay', 'retry after a failed attempt');
});

test('final payment states are shown even with the feature off', () => {
  assert.equal(paymentState(booking({ payment: { status: 'succeeded' } }), false, now), 'paid');
  assert.equal(paymentState(booking({ status: 'cancelled_by_customer', payment: { status: 'refunded' } }), false, now), 'refunded');
  assert.equal(paymentState(booking({ payment: { status: 'processing' } }), true, now), 'processing');
});

test('cancel text mentions the refund only when money was taken', () => {
  assert.match(cancelRefundNote(booking({ payment: { status: 'succeeded' } })) ?? '', /refunded in full/);
  assert.equal(cancelRefundNote(booking()), null);
  assert.equal(cancelRefundNote(booking({ payment: { status: 'canceled' } })), null);
});

test('card payments are off by default', () => {
  assert.equal(cardPaymentsEnabled, false);
});

test('booking rows map the payment and the barber card flag', () => {
  const row = {
    id: 'b1', barber_id: 'x', customer_id: 'c', service_id: 's', service_name: 'Haircut', price_minor: 35000,
    duration_minutes: 45, starts_at: '2026-12-11T10:00:00Z', ends_at: '2026-12-11T10:45:00Z', status: 'confirmed',
    note: null, created_at: '2026-12-01T10:00:00Z', customer: { full_name: 'C' },
    barber: { display_name: 'Adam', avatar_url: null, card_payments_enabled: true }, review: [], payment: [{ status: 'succeeded' }],
  } as unknown as BookingRow;
  const b = mapBooking(row);
  assert.equal(b.barberAcceptsCards, true);
  assert.deepEqual(b.payment, { status: 'succeeded' });
  assert.equal(mapBooking({ ...row, payment: null } as BookingRow).payment, undefined);
});

test('demo mode refuses to create payments (no fake payments)', async () => {
  __resetMockData();
  await mockAuth.signIn('oskar.holm@example.com', DEMO_PASSWORD);
  await assert.rejects(api.createBookingPayment('anything'), (e) => e instanceof DataSourceError && e.code === 'not_configured');
});
