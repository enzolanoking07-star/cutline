import assert from 'node:assert/strict';
const assertEquals = (a: unknown, b: unknown) => assert.deepEqual(a, b);
import { bookingToRefund } from './refunds.ts';

const id = '11111111-1111-4111-8111-111111111111';
const upd = (now: string, before: string) => ({ type: 'UPDATE', table: 'bookings', record: { id, status: now }, old_record: { status: before } });

Deno.test('refunds when a confirmed booking is cancelled', () => {
  assertEquals(bookingToRefund(upd('cancelled_by_customer', 'confirmed')), id);
  assertEquals(bookingToRefund(upd('cancelled_by_barber', 'confirmed')), id);
});

Deno.test('ignores other transitions and bad payloads', () => {
  assertEquals(bookingToRefund(upd('completed', 'confirmed')), null);
  assertEquals(bookingToRefund(upd('no_show', 'confirmed')), null);
  assertEquals(bookingToRefund(upd('cancelled_by_customer', 'cancelled_by_barber')), null);
  assertEquals(bookingToRefund({ ...upd('cancelled_by_customer', 'confirmed'), table: 'payments' }), null);
  assertEquals(bookingToRefund({ type: 'UPDATE', table: 'bookings', record: { id: 'x', status: 'rejected' } }), null);
  assertEquals(bookingToRefund(null), null);
});
