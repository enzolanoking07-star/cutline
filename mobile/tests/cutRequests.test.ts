import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetError, cutRequestError, isRequestOpen, parseKr, startsAtOn, todayKey } from '../src/lib/cutRequests';
import type { NewCutRequest } from '../src/types/models';

const now = new Date(2026, 11, 19, 12, 0);
const base: NewCutRequest = {
  budgetMinor: 25000,
  wantedDate: '2026-12-22',
  area: 'Södermalm',
  city: 'Stockholm',
  locationType: 'salon',
  clientele: 'men',
};

test('kronor are parsed from what people type', () => {
  assert.equal(parseKr('250'), 25000);
  assert.equal(parseKr(' 1 200 kr'), 120000);
  assert.equal(parseKr('99,50'), 9950);
  assert.equal(parseKr('abc'), null);
});

test('budget must be between 50 and 3000 kr', () => {
  assert.ok(budgetError(null));
  assert.ok(budgetError(4000));
  assert.ok(budgetError(300100));
  assert.equal(budgetError(25000), null);
});

test('a request needs a day within 30 days, an area and a home address for home visits', () => {
  assert.equal(cutRequestError(base, now), null);
  assert.ok(cutRequestError({ ...base, wantedDate: '2026-12-18' }, now));
  assert.ok(cutRequestError({ ...base, wantedDate: '2027-02-01' }, now));
  assert.ok(cutRequestError({ ...base, area: ' ' }, now));
  assert.ok(cutRequestError({ ...base, locationType: 'customer_home' }, now));
  assert.equal(cutRequestError({ ...base, locationType: 'customer_home', address: 'Ringvägen 1' }, now), null);
});

test('requests close when their day has passed', () => {
  assert.equal(todayKey(now), '2026-12-19');
  assert.equal(isRequestOpen({ status: 'open', wantedDate: '2026-12-19' }, now), true);
  assert.equal(isRequestOpen({ status: 'open', wantedDate: '2026-12-18' }, now), false);
  assert.equal(isRequestOpen({ status: 'booked', wantedDate: '2026-12-25' }, now), false);
});

test('offer times are read as a clock time on the wanted day', () => {
  const iso = startsAtOn('2026-12-22', '14:30')!;
  const d = new Date(iso);
  assert.equal(todayKey(d), '2026-12-22');
  assert.equal(d.getHours(), 14);
  assert.equal(d.getMinutes(), 30);
  assert.equal(startsAtOn('2026-12-22', '25:00'), null);
  assert.equal(startsAtOn('2026-12-22', 'två'), null);
});
