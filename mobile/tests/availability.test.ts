/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findNextAvailable, getSlotsForDay, overlaps } from '../src/lib/availability.ts';
import type { Booking, WorkingHours } from '../src/types/models.ts';

// Monday 2030-01-07, far enough in the future that lead time never interferes.
const monday = new Date(2030, 0, 7);
const now = new Date(2030, 0, 1, 12, 0);
const hours: WorkingHours[] = [{ weekday: 1, start: '09:00', end: '12:00' }];

const booking = (h: number, m: number, minutes: number, status: Booking['status'] = 'confirmed'): Booking => {
  const start = new Date(2030, 0, 7, h, m);
  return {
    id: `b${h}${m}`, barberId: 'x', customerId: 'c', customerName: 'C', serviceId: 's', serviceName: 'Cut',
    priceMinor: 30000, durationMinutes: minutes, startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + minutes * 60000).toISOString(), status, createdAt: now.toISOString(),
  };
};

test('overlaps treats touching intervals as free', () => {
  assert.equal(overlaps(0, 10, 10, 20), false);
  assert.equal(overlaps(0, 11, 10, 20), true);
});

test('slots fit inside working hours', () => {
  const slots = getSlotsForDay({ date: monday, durationMinutes: 45, workingHours: hours, bookings: [], now });
  assert.equal(new Date(slots[0].startsAt).getHours(), 9);
  const last = new Date(slots.at(-1)!.endsAt);
  assert.ok(last.getHours() * 60 + last.getMinutes() <= 12 * 60, 'last slot must end by closing');
  assert.ok(slots.every((s) => s.available));
});

test('closed days have no slots', () => {
  const tuesday = new Date(2030, 0, 8);
  assert.deepEqual(getSlotsForDay({ date: tuesday, durationMinutes: 30, workingHours: hours, bookings: [], now }), []);
});

test('confirmed and pending bookings block overlapping slots (no double booking)', () => {
  const slots = getSlotsForDay({ date: monday, durationMinutes: 30, workingHours: hours, bookings: [booking(10, 0, 45), booking(11, 30, 30, 'pending')], now });
  const at = (h: number, m: number) => slots.find((s) => { const d = new Date(s.startsAt); return d.getHours() === h && d.getMinutes() === m; })!;
  assert.equal(at(9, 30).available, true); // ends 10:00 exactly
  assert.equal(at(9, 45).available, false); // overlaps 10:00
  assert.equal(at(10, 30).available, false);
  assert.equal(at(10, 45).available, true); // booking ends 10:45
  assert.equal(at(11, 30).available, false); // pending also blocks
});

test('cancelled and rejected bookings free the slot', () => {
  const slots = getSlotsForDay({ date: monday, durationMinutes: 30, workingHours: hours, bookings: [booking(10, 0, 30, 'cancelled_by_customer'), booking(10, 0, 30, 'rejected')], now });
  assert.ok(slots.every((s) => s.available));
});

test('slots inside the minimum lead time are unavailable', () => {
  const justBefore = new Date(2030, 0, 7, 9, 30);
  const slots = getSlotsForDay({ date: monday, durationMinutes: 30, workingHours: hours, bookings: [], now: justBefore });
  const first = slots.find((s) => s.available)!;
  assert.equal(new Date(first.startsAt).getHours(), 10);
  assert.equal(new Date(first.startsAt).getMinutes(), 30);
});

test('findNextAvailable skips fully booked days', () => {
  const full = [booking(9, 0, 180)];
  const next = findNextAvailable({ durationMinutes: 30, workingHours: hours, bookings: full, now: new Date(2030, 0, 7, 0, 0) });
  assert.equal(new Date(next!).getDate(), 14); // the following Monday
});
