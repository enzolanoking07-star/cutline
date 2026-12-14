import assert from 'node:assert/strict';
import { test } from 'node:test';
import { levelBadge, levelFor, levelPoints, levelProgress, type LevelStats } from '../src/lib/levels';
import { relevanceScore } from '../src/lib/ranking';
import type { BarberListItem } from '../src/types/models';

const zero: LevelStats = {
  completed: 0, repeatCustomers: 0, fiveStar: 0, fourStar: 0, lowStar: 0,
  barberCancellations: 0, upheldReports: 0, ratingAverage: 0, ratingCount: 0,
};

test('points follow the published rules and never go below zero', () => {
  assert.equal(levelPoints({ ...zero, completed: 3, repeatCustomers: 1, fiveStar: 1, fourStar: 1 }), 30 + 20 + 5 + 2);
  assert.equal(levelPoints({ ...zero, completed: 1, lowStar: 1, barberCancellations: 1 }), 0);
  assert.equal(levelPoints({ ...zero, completed: 10, upheldReports: 1 }), 50);
});

test('levels match the server thresholds (supabase _level_for)', () => {
  assert.equal(levelFor(0, 0, 0), 1);
  assert.equal(levelFor(99, 0, 0), 1);
  assert.equal(levelFor(100, 0, 0), 2);
  assert.equal(levelFor(300, 0, 0), 3);
  assert.equal(levelFor(700, 4.2, 50), 3, 'level 4 needs a 4.3 rating');
  assert.equal(levelFor(700, 4.5, 4), 3, 'level 4 needs 5 reviews');
  assert.equal(levelFor(700, 4.3, 5), 4);
  assert.equal(levelFor(5000, 4.5, 100), 4, 'level 5 needs a 4.6 rating');
  assert.equal(levelFor(1500, 4.6, 15), 5);
});

test('badges only from level 4', () => {
  assert.equal(levelBadge(1), undefined);
  assert.equal(levelBadge(3), undefined);
  assert.equal(levelBadge(4), 'Populär');
  assert.equal(levelBadge(5), 'Rekommenderad');
  assert.equal(levelBadge(undefined), undefined);
});

test('progress tells a new barber what to do next', () => {
  const p = levelProgress({ ...zero, completed: 4 });
  assert.equal(p.points, 40);
  assert.equal(p.level.level, 1);
  assert.equal(p.next?.level, 2);
  assert.equal(p.fraction, 0.4);
  assert.match(p.tips[0], /60 poäng kvar.*6 genomförda bokningar/);

  const blocked = levelProgress({ ...zero, completed: 70, ratingAverage: 4.1, ratingCount: 3 });
  assert.equal(blocked.level.level, 3);
  assert.ok(blocked.tips.some((t) => /2 recensioner/.test(t)));
  assert.ok(blocked.tips.some((t) => /4,3/.test(t)));

  const top = levelProgress({ ...zero, completed: 200, ratingAverage: 4.9, ratingCount: 40 });
  assert.equal(top.level.level, 5);
  assert.equal(top.next, undefined);
  assert.equal(top.fraction, 1);
});

test('a higher level ranks higher when everything else is equal', () => {
  const base = {
    ratingAverage: 4.8, ratingCount: 20, distanceKm: 1, isNew: false, nextAvailable: undefined,
  } as unknown as BarberListItem;
  assert.ok(relevanceScore({ ...base, level: 5 }) > relevanceScore({ ...base, level: 1 }));
});
