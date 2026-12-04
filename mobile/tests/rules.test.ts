/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canCancel, isUpcoming } from '../src/lib/bookingRules.ts';
import { monthlyEarnings } from '../src/lib/earnings.ts';
import { bayesianRating, PLATFORM_MEAN_RATING } from '../src/lib/ranking.ts';
import type { Booking } from '../src/types/models.ts';

const now = new Date(2030, 5, 10, 12, 0);
const mk = (hoursFromNow: number, status: Booking['status'], priceMinor = 40000): Booking => {
  const start = new Date(now.getTime() + hoursFromNow * 3600000);
  return {
    id: String(Math.random()), barberId: 'b', customerId: 'c', customerName: 'C', serviceId: 's', serviceName: 'Cut',
    priceMinor, durationMinutes: 30, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 1800000).toISOString(),
    status, createdAt: now.toISOString(),
  };
};

test('free cancellation more than 24h ahead, late inside 24h', () => {
  assert.deepEqual(canCancel(mk(48, 'confirmed'), 'customer', now), { allowed: true, late: false });
  assert.deepEqual(canCancel(mk(3, 'confirmed'), 'customer', now), { allowed: true, late: true });
});

test('past or finished bookings cannot be cancelled', () => {
  assert.equal(canCancel(mk(-2, 'confirmed'), 'customer', now).allowed, false);
  assert.equal(canCancel(mk(10, 'cancelled_by_customer'), 'customer', now).allowed, false);
  assert.equal(isUpcoming(mk(10, 'completed'), now), false);
});

test('barbers reject pending requests instead of cancelling', () => {
  assert.equal(canCancel(mk(48, 'pending'), 'barber', now).allowed, false);
});

test('new barbers start at the platform mean, not zero', () => {
  assert.equal(bayesianRating(0, 0), PLATFORM_MEAN_RATING);
  // One perfect review should not outrank a long, excellent track record.
  assert.ok(bayesianRating(5, 1) < bayesianRating(4.9, 200));
  // But a new barber is not ranked below an established mediocre one.
  assert.ok(bayesianRating(0, 0) > bayesianRating(4.0, 300));
});

test('monthly earnings apply 15% commission to completed bookings only', () => {
  const list = [mk(-24, 'completed', 40000), mk(-48, 'completed', 20000), mk(-30, 'cancelled_by_customer', 99900), mk(24, 'confirmed', 35000)];
  const e = monthlyEarnings(list, now);
  assert.equal(e.grossMinor, 60000);
  assert.equal(e.commissionMinor, 9000);
  assert.equal(e.netMinor, 51000);
  assert.equal(e.expectedMinor, 35000);
});
