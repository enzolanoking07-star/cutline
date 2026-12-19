import assert from 'node:assert/strict';
import { test } from 'node:test';
import { profileStrength } from '../src/lib/profileStrength';

const empty = { avatarUrl: '', coverUrl: '', portfolio: [], bio: '', specialties: [], services: [], workingHours: [], address: '' };

test('profile strength lists what is missing, most important first', () => {
  const s = profileStrength(empty);
  assert.equal(s.percent, 0);
  assert.equal(s.missing[0].key, 'services');
  assert.equal(s.missing[0].route, '/settings/services');
  assert.equal(s.missing.find((m) => m.key === 'address')?.route, '/settings/place');

  const full = profileStrength({
    avatarUrl: 'a', coverUrl: 'c',
    portfolio: [1, 2, 3].map((i) => ({ id: String(i), barberId: 'b', imageUrl: 'x', sortOrder: i })) as never,
    bio: 'x'.repeat(60), specialties: ['Fades'],
    services: [{ isActive: true }] as never, workingHours: [{ weekday: 1, start: '09:00', end: '17:00' }], address: 'Götgatan 1',
  });
  assert.equal(full.percent, 100);
  assert.equal(full.missing.length, 0);

  const half = profileStrength({ ...empty, avatarUrl: 'a', address: 'x', specialties: ['y'], workingHours: [{ weekday: 1, start: '09:00', end: '17:00' }] });
  assert.equal(half.percent, 50);
});
