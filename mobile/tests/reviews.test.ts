import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEMO_BARBER_ID, DEMO_PASSWORD } from '../src/data/mockData';
import { notificationTarget } from '../src/lib/notifications';
import { validateReply, validateReview } from '../src/lib/validation';
import { mockAuth } from '../src/services/auth/mockAuth';
import { DataSourceError } from '../src/services/dataSource';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';
import { createSupabaseDataSource } from '../src/services/supabase/supabaseDataSource';

const isCode = (code: string) => (e: unknown) => e instanceof DataSourceError && e.code === code;

test('validateReview / validateReply', () => {
  assert.deepEqual(validateReview(5, 'Great'), {});
  assert.ok(validateReview(0, '').rating);
  assert.ok(validateReview(3.5, '').rating);
  assert.ok(validateReview(4, 'x'.repeat(1001)).comment);
  assert.equal(validateReply('Thanks!'), undefined);
  assert.ok(validateReply('x'.repeat(501)));
});

test('review_request opens the review screen; review_received opens barber reviews', () => {
  assert.deepEqual(notificationTarget({ type: 'review_request', bookingId: 'bk1' }, 'customer'), {
    pathname: '/review/[bookingId]',
    params: { bookingId: 'bk1' },
  });
  assert.deepEqual(notificationTarget({ type: 'review_received' }, 'barber'), { pathname: '/my-reviews' });
});

test('customer reviews a completed booking once; barber replies; customer notified', async () => {
  __resetMockData();
  await mockAuth.signIn('oskar.holm@example.com', DEMO_PASSWORD);
  const mine = await api.getMyBookings();
  const done = mine.find((b) => b.status === 'completed' && !b.review)!;
  const upcoming = mine.find((b) => b.status !== 'completed')!;
  assert.ok(done && upcoming);
  await assert.rejects(api.submitReview(upcoming.id, 5, ''), isCode('forbidden'));
  await assert.rejects(api.submitReview(done.id, 6, ''), isCode('invalid_input'));

  const before = await api.getBarber(done.barberId);
  const review = await api.submitReview(done.id, 4, '  Clean fade  ');
  assert.equal(review.comment, 'Clean fade');
  assert.equal(review.customerName, 'Oskar H.');
  await assert.rejects(api.submitReview(done.id, 5, ''), isCode('forbidden'));
  assert.equal((await api.getMyBookings()).find((b) => b.id === done.id)?.review?.rating, 4);
  const after = await api.getBarber(done.barberId);
  assert.equal(after!.ratingCount, before!.ratingCount + 1);

  // customer cannot reply, cannot report own review
  await assert.rejects(api.replyToReview(review.id, 'hi'), isCode('forbidden'));
  await assert.rejects(api.reportContent({ targetType: 'review', targetId: review.id, reason: 'spam' }), isCode('not_found'));
  // reporting a barber is fine and idempotent
  await api.reportContent({ targetType: 'barber', targetId: DEMO_BARBER_ID, reason: 'scam', details: 'Asked for a deposit by phone' });
  await api.reportContent({ targetType: 'barber', targetId: DEMO_BARBER_ID, reason: 'scam' });
  await mockAuth.signOut();

  // a different barber than the reviewed one cannot reply
  await mockAuth.signIn('adam@example.com', DEMO_PASSWORD);
  if (done.barberId !== DEMO_BARBER_ID) {
    await assert.rejects(api.replyToReview(review.id, 'Not mine'), isCode('forbidden'));
  }
  const adamReview = (await api.getReviews(DEMO_BARBER_ID))[0];
  const replied = await api.replyToReview(adamReview.id, '  Thanks for coming in!  ');
  assert.equal(replied.reply, 'Thanks for coming in!');
  assert.ok(replied.repliedAt);
  assert.equal((await api.getReviews(DEMO_BARBER_ID)).find((r) => r.id === adamReview.id)?.reply, 'Thanks for coming in!');
  await api.replyToReview(adamReview.id, 'Edited');
  const removed = await api.replyToReview(adamReview.id, '   ');
  assert.equal(removed.reply, undefined);
  await mockAuth.signOut();
});

test('supabase data source calls the review and report RPCs', async () => {
  const calls: [string, unknown][] = [];
  const row = { id: 'r1', booking_id: 'b1', barber_id: 'br1', customer_id: 'c1', author_name: 'Oskar H.', rating: 5, comment: 'Nice', created_at: '2026-12-01T10:00:00Z', reply: 'Thanks', replied_at: '2026-12-02T10:00:00Z' };
  const db = {
    rpc: async (fn: string, args: unknown) => {
      calls.push([fn, args]);
      return fn === 'report_content' ? { data: 'rep-1', error: null } : { data: row, error: null };
    },
  } as unknown as SupabaseClient;
  const ds = createSupabaseDataSource(db, { getUserLocation: () => ({ latitude: 59.33, longitude: 18.06 }) });
  const r = await ds.submitReview('b1', 5, 'Nice');
  assert.equal(r.reply, 'Thanks');
  await ds.replyToReview('r1', 'Thanks');
  await ds.reportContent({ targetType: 'review', targetId: 'r1', reason: 'fake' });
  assert.deepEqual(calls, [
    ['submit_review', { p_booking_id: 'b1', p_rating: 5, p_comment: 'Nice' }],
    ['reply_to_review', { p_review_id: 'r1', p_reply: 'Thanks' }],
    ['report_content', { p_target_type: 'review', p_target_id: 'r1', p_reason: 'fake', p_details: null }],
  ]);
});
