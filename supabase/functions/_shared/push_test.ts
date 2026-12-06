import assert from 'node:assert/strict';
import { buildMessages, deadTokens, parseWebhook } from './push.ts';
import { timingSafeEqual } from './security.ts';

const record = { id: 'n1', user_id: 'u1', type: 'booking_confirmed', title: 'Booking confirmed', body: 'Adam confirmed', booking_id: 'b1', barber_id: null };

Deno.test('accepts only notification INSERT webhooks', () => {
  assert.deepEqual(parseWebhook({ type: 'INSERT', table: 'notifications', schema: 'public', record }), { ...record, conversation_id: null });
  assert.equal(parseWebhook({ type: 'UPDATE', table: 'notifications', record }), null);
  assert.equal(parseWebhook({ type: 'INSERT', table: 'bookings', record }), null);
  assert.equal(parseWebhook({ type: 'INSERT', table: 'notifications', record: { id: 1 } }), null);
  assert.equal(parseWebhook(null), null);
});

Deno.test('one message per token with routing data', () => {
  const m = buildMessages(record, ['ExponentPushToken[a]', 'ExponentPushToken[b]']);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0].data, { notificationId: 'n1', type: 'booking_confirmed', bookingId: 'b1' });
});

Deno.test('dead tokens are detected from tickets', () => {
  const m = buildMessages(record, ['A', 'B', 'C']);
  const dead = deadTokens(m, [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'error', details: { error: 'MessageRateExceeded' } }]);
  assert.deepEqual(dead, ['B']);
});

Deno.test('secret comparison', () => {
  assert.ok(timingSafeEqual('s3cret', 's3cret'));
  assert.ok(!timingSafeEqual('s3cret', 's3cre'));
  assert.ok(!timingSafeEqual('', 'x'));
});

Deno.test('chat notifications carry the conversation id', () => {
  const n = parseWebhook({ type: 'INSERT', table: 'notifications', record: { id: 'n3', user_id: 'u1', type: 'chat_request', title: 'Ny chattförfrågan', body: 'Oskar H.: Hej', conversation_id: 'c1' } });
  assert.equal(n?.conversation_id, 'c1');
  assert.equal(buildMessages(n!, ['ExponentPushToken[abc]'])[0].data.conversationId, 'c1');
});
