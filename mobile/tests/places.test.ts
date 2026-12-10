import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findCity, inSweden, placeKey, suggestCities, tidyCityName } from '../src/lib/places';
import { validateProfile } from '../src/lib/validation';

test('findCity ignores case, accents and aliases', () => {
  assert.equal(findCity('  malmo ')?.name, 'Malmö');
  assert.equal(findCity('GÖTEBORG')?.name, 'Göteborg');
  assert.equal(findCity('gothenburg')?.name, 'Göteborg');
  assert.equal(findCity('Ingenstans'), undefined);
  assert.equal(placeKey(' Ängel  holm '), 'angel holm');
});

test('suggestCities puts prefix matches first', () => {
  const s = suggestCities('st');
  assert.equal(s[0].name, 'Stockholm');
  assert.deepEqual(suggestCities(''), []);
  assert.ok(suggestCities('borg').some((c) => c.name === 'Göteborg'));
});

test('tidyCityName keeps known spelling and capitalises others', () => {
  assert.equal(tidyCityName('lund'), 'Lund');
  assert.equal(tidyCityName('  åre '), 'Åre');
});

test('inSweden rejects places abroad', () => {
  assert.ok(inSweden({ latitude: 57.7, longitude: 11.97 }));
  assert.ok(!inSweden({ latitude: 52.52, longitude: 13.4 }));
});

test('validateProfile requires a city when one is asked for', () => {
  const base = { displayName: 'Ali', bio: '', address: 'Storgatan 1', area: '', years: '3' };
  assert.equal(validateProfile({ ...base, city: '' }).errors.city !== undefined, true);
  assert.equal(validateProfile({ ...base, city: 'Umeå' }).valid, true);
  assert.equal(validateProfile(base).errors.area, 'Obligatoriskt');
});
