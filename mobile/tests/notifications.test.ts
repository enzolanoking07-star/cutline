import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEMO_BARBER_ID, DEMO_PASSWORD } from '../src/data/mockData';
import { canRecordOutcome, notificationTarget, shortName, timeAgo } from '../src/lib/notifications';
import { mockAuth } from '../src/services/auth/mockAuth';
import { DataSourceError } from '../src/services/dataSource';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';

test('shortName mirrors short_display_name', () => {
  assert.equal(shortName('Erik Svensson'), 'Erik S.');
  assert.equal(shortName('  Ana  de la  cruz '), 'Ana C.');
  assert.equal(shortName('Madonna'), 'Madonna');
});

test('timeAgo buckets', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  assert.equal(timeAgo('2026-12-04T11:59:30Z', now), 'nu');
  assert.equal(timeAgo('2026-12-04T11:55:00Z', now), '5 min');
  assert.equal(timeAgo('2026-12-04T09:00:00Z', now), '3 h');
  assert.equal(timeAgo('2026-12-02T12:00:00Z', now), '2 d');
});

test('canRecordOutcome only for started confirmed bookings', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  assert.equal(canRecordOutcome({ status: 'confirmed', startsAt: '2026-12-04T11:00:00Z' }, now), true);
  assert.equal(canRecordOutcome({ status: 'confirmed', startsAt: '2026-12-04T13:00:00Z' }, now), false);
  assert.equal(canRecordOutcome({ status: 'pending', startsAt: '2026-12-04T11:00:00Z' }, now), false);
});

test('notificationTarget routes by role', () => {
  assert.deepEqual(notificationTarget({ type: 'booking_requested' }, 'barber'), { pathname: '/schedule' });
  assert.deepEqual(notificationTarget({ type: 'booking_confirmed' }, 'customer'), { pathname: '/bookings' });
  assert.deepEqual(notificationTarget({ type: 'review_reply', barberId: 'b1' }, 'customer'), { pathname: '/barber/[id]', params: { id: 'b1' } });
  assert.equal(notificationTarget({ type: 'barber_approved' }, 'customer'), null);
});

async function firstFreeSlot(serviceId: string) {
  for (let d = 1; d <= 14; d++) {
    const date = new Date();
    date.setDate(date.getDate() + d);
    const slot = (await api.getSlots(DEMO_BARBER_ID, serviceId, date)).find((s) => s.available);
    if (slot) return slot.startsAt;
  }
  throw new Error('no free slot');
}

test('booking lifecycle creates notifications for the other party', async () => {
  __resetMockData();
  await mockAuth.signIn('oskar.holm@example.com', DEMO_PASSWORD);
  const barber = (await api.getBarber(DEMO_BARBER_ID))!;
  const service = barber.services.find((s) => s.isActive)!;
  const booking = await api.createBooking({ barberId: DEMO_BARBER_ID, serviceId: service.id, startsAt: await firstFreeSlot(service.id) });
  assert.equal(await api.getUnreadCount(), 0, 'customer gets nothing for their own request');

  await mockAuth.signOut();
  await mockAuth.signIn('adam@example.com', DEMO_PASSWORD);
  const barberInbox = await api.getNotifications();
  assert.equal(barberInbox[0].type, 'booking_requested');
  assert.equal(barberInbox[0].bookingId, booking.id);
  assert.match(barberInbox[0].body, /Oskar H\./);
  assert.equal(await api.getUnreadCount(), 1);
  await api.markNotificationsRead([barberInbox[0].id]);
  assert.equal(await api.getUnreadCount(), 0);

  await api.respondToBooking(booking.id, true);
  await assert.rejects(api.setBookingOutcome(booking.id, 'completed'), (e: DataSourceError) => e.code === 'forbidden', 'cannot complete before start');

  await mockAuth.signOut();
  await mockAuth.signIn('oskar.holm@example.com', DEMO_PASSWORD);
  const inbox = await api.getNotifications();
  assert.deepEqual(inbox.map((n) => n.type), ['booking_confirmed']);
  await api.markNotificationsRead();
  assert.equal(await api.getUnreadCount(), 0);
  await assert.rejects(api.setBookingOutcome(booking.id, 'completed'), (e: DataSourceError) => e.code === 'forbidden', 'customer cannot set outcome');
  await assert.rejects(api.registerPushToken('not-a-token', 'ios'), (e: DataSourceError) => e.code === 'invalid_input');
  await api.registerPushToken('ExponentPushToken[abcdefghijklmnop]', 'ios');
  await mockAuth.signOut();
  assert.equal(await api.getUnreadCount(), 0, 'signed out has no unread');
});

test('a customer does not see notifications from an earlier barber profile', async () => {
  const { notificationTypesFor } = await import('../src/lib/notifications');
  const customer = notificationTypesFor('customer');
  assert.ok(!customer.includes('barber_suspended'));
  assert.ok(!customer.includes('booking_requested'));
  assert.ok(customer.includes('cut_offer') && customer.includes('chat_message'));
  const barber = notificationTypesFor('barber');
  assert.ok(barber.includes('barber_suspended') && !barber.includes('booking_confirmed'));
});
