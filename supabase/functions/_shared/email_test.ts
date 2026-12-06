import assert from 'node:assert/strict';
import { buildEmail, EMAIL_TYPES, shouldEmail, siteOrigin } from './email.ts';

const n = {
  id: 'n1', user_id: 'u1', type: 'booking_requested', title: 'Ny bokningsförfrågan',
  body: 'Erik S. · Klippning · mån 7 dec 10:00', booking_id: 'b1', barber_id: 'x1',
};

Deno.test('which notifications are emailed, and the opt-out', () => {
  assert.ok(shouldEmail('booking_requested', true));
  assert.ok(shouldEmail('booking_reminder', null));
  assert.ok(!shouldEmail('booking_confirmed', false));
  assert.ok(!shouldEmail('review_received', true));
  assert.ok(!shouldEmail('review_reply', true));
  // Account notices go out even with booking emails off.
  assert.ok(shouldEmail('barber_approved', false));
  assert.ok(shouldEmail('barber_suspended', false));
  assert.ok(!EMAIL_TYPES.has('unknown'));
});

Deno.test('site link only for https addresses', () => {
  assert.equal(siteOrigin('https://cutline.se/'), 'https://cutline.se');
  assert.equal(siteOrigin('http://cutline.se'), '');
  assert.equal(siteOrigin('javascript:alert(1)'), '');
  assert.equal(siteOrigin(undefined), '');
});

Deno.test('builds a Swedish email with a link to the notifications', () => {
  const e = buildEmail(n, { name: 'Adam Lindqvist', site: 'https://cutline.se' });
  assert.equal(e.subject, 'Ny bokningsförfrågan');
  assert.match(e.text, /^Hej Adam!/);
  assert.match(e.text, /Svara på förfrågan: https:\/\/cutline.se\/notifications/);
  assert.match(e.html, /href="https:\/\/cutline.se\/notifications"/);
  assert.match(e.html, /<html lang="sv">/);
  assert.match(e.text, /stänga av e-postnotiser/);
});

Deno.test('user-controlled text is escaped and the subject is one line', () => {
  const e = buildEmail(
    { ...n, title: 'Ny\r\nBcc: x@evil.test', body: '<img src=x onerror=alert(1)> & "hej"' },
    { name: '<b>Eve</b>', site: '' },
  );
  assert.ok(!/[\r\n]/.test(e.subject));
  assert.ok(!e.html.includes('<img src=x'));
  assert.ok(e.html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;hej&quot;'));
  assert.ok(!e.html.includes('<b>Eve</b>'));
  assert.ok(!e.html.includes('href='), 'no button without a site address');
});

Deno.test('account notices say why they are sent', () => {
  const e = buildEmail({ ...n, type: 'barber_suspended', title: 'Profilen är pausad', body: 'Kontakta supporten.' }, {});
  assert.match(e.text, /gäller ditt konto/);
  assert.match(e.text, /^Hej!/);
});

Deno.test('chat emails link to the chat', () => {
  const n = {
    id: 'n2', user_id: 'u1', type: 'chat_message', title: 'Nytt meddelande från Adam Lindqvist', body: 'Ja, absolut!',
    booking_id: null, barber_id: 'x1', conversation_id: '11111111-1111-4111-8111-111111111111',
  };
  assert.equal(shouldEmail('chat_message', true), true);
  assert.equal(shouldEmail('chat_request', false), false);
  assert.equal(shouldEmail('chat_declined', true), false);
  const e = buildEmail(n, { site: 'https://cutline.se' });
  assert.ok((e.html).includes('https://cutline.se/chat/11111111-1111-4111-8111-111111111111'));
  assert.ok((e.text).includes('Svara: https://cutline.se/chat/'));
  // A malformed id falls back to the notifications page.
  assert.ok((buildEmail({ ...n, conversation_id: '../x' }, { site: 'https://cutline.se' }).text).includes('/notifications'));
});
