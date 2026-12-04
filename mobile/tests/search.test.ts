/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREAS } from '../src/lib/areas';
import { coarsen, nearestArea, normalizeSearch, searchMatches } from '../src/lib/search';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';

const ADAM = 'b0000000-0000-4000-8000-000000000001';
const at = (name: string) => AREAS.find((a) => a.name === name)!.location;

test('text matching mirrors the server: accents, case, every word, one-letter typos', () => {
  assert.equal(normalizeSearch('Södermalm Götgatan'), 'sodermalm gotgatan');
  const text = 'Adam Lindqvist Södermalm Stockholm Götgatan 48 Skin fades';
  assert.ok(searchMatches(text, 'sodermalm'));
  assert.ok(searchMatches(text, 'FADE södermalm'));
  assert.ok(!searchMatches(text, 'fade vasastan'));
  assert.ok(searchMatches(text, 'sodermalmm'), 'extra letter');
  assert.ok(searchMatches(text, 'lindqvst'), 'missing letter');
  assert.ok(!searchMatches(text, 'ostermalm'), 'a different area is not a typo');
  assert.ok(!searchMatches(text, '%'), 'no wildcards');
  assert.ok(searchMatches(text, '   '));
});

test('location helpers: nearest area and ~100 m rounding', () => {
  assert.equal(nearestArea({ latitude: 59.316, longitude: 18.072 }).area.name, 'Södermalm');
  assert.deepEqual(coarsen({ latitude: 59.316789, longitude: 18.072345 }), { latitude: 59.317, longitude: 18.072 });
});

test('demo search: distances depend on where you search from', async () => {
  __resetMockData();
  const fromSoder = await api.searchBarbers({ near: at('Södermalm'), sort: 'distance', limit: 50 });
  const fromSolna = await api.searchBarbers({ near: at('Solna'), sort: 'distance', limit: 50 });
  assert.notEqual(fromSoder.items[0].id, fromSolna.items[0].id);
  const adamSoder = fromSoder.items.find((b) => b.id === ADAM)!;
  const adamSolna = fromSolna.items.find((b) => b.id === ADAM)!;
  assert.ok(adamSoder.distanceKm < 1.5 && adamSolna.distanceKm > 4, `${adamSoder.distanceKm} / ${adamSolna.distanceKm}`);
  const near = await api.searchBarbers({ near: at('Solna'), maxDistanceKm: 3, limit: 50 });
  assert.ok(near.items.every((b) => b.distanceKm <= 3));
  assert.ok(!near.items.some((b) => b.id === ADAM));
});

test('demo search: pages are stable and complete', async () => {
  __resetMockData();
  const all = await api.searchBarbers({ sort: 'rating', limit: 50 });
  const p1 = await api.searchBarbers({ sort: 'rating', limit: 3, offset: 0 });
  const p2 = await api.searchBarbers({ sort: 'rating', limit: 3, offset: 3 });
  assert.equal(p1.total, all.total);
  assert.deepEqual([...p1.items, ...p2.items].map((b) => b.id), all.items.slice(0, 6).map((b) => b.id));
  const past = await api.searchBarbers({ offset: 500 });
  assert.equal(past.items.length, 0);
  assert.equal(past.total, all.total);
  await assert.rejects(api.searchBarbers({ query: 'x'.repeat(101) }));
});
