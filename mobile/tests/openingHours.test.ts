import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hoursFor, openStatus } from '../src/lib/openingHours';

const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: '09:00', end: '18:00' }));
// 2026-12-14 is a Monday.
const at = (iso: string) => new Date(iso);

test('opening hours text', () => {
  assert.equal(hoursFor(weekdays, 1), '09:00–18:00');
  assert.equal(hoursFor(weekdays, 0), 'Stängt');
  assert.deepEqual(openStatus(weekdays, at('2026-12-14T10:00:00')), { open: true, text: 'Öppet nu · stänger 18:00' });
  assert.deepEqual(openStatus(weekdays, at('2026-12-14T07:30:00')), { open: false, text: 'Stängt · öppnar 09:00' });
  assert.deepEqual(openStatus(weekdays, at('2026-12-14T18:00:00')), { open: false, text: 'Stängt · öppnar imorgon 09:00' });
  assert.deepEqual(openStatus(weekdays, at('2026-12-19T12:00:00')), { open: false, text: 'Stängt · öppnar måndag 09:00' });
  assert.equal(openStatus([]).text, 'Inga öppettider angivna');
});
