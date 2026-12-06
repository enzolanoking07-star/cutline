import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEMO_BARBER_ID, DEMO_PASSWORD } from '../src/data/mockData';
import { conversationSubtitle, mergeMessages, sortInbox, totalUnread, validateChatText } from '../src/lib/chat';
import { messagePreview, notificationTarget } from '../src/lib/notifications';
import { mockAuth } from '../src/services/auth/mockAuth';
import { DataSourceError } from '../src/services/dataSource';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';
import type { ChatMessage, Conversation } from '../src/types/models';

const signIn = async (email: string) => {
  await mockAuth.signOut().catch(() => undefined);
  await mockAuth.signIn(email, DEMO_PASSWORD);
};
const CUSTOMER = 'oskar.holm@example.com';
const BARBER = 'adam@example.com';

async function rejects(p: Promise<unknown>, message: RegExp) {
  await assert.rejects(p, (e: unknown) => e instanceof DataSourceError && message.test(e.message));
}

test('chat text validation', () => {
  assert.equal(validateChatText('  ', 500), 'Skriv ett meddelande.');
  assert.match(validateChatText('x'.repeat(501), 500) ?? '', /högst 500/);
  assert.equal(validateChatText(' Hej ', 500), undefined);
  assert.equal(messagePreview('Hej\n\nhur   mår du?'), 'Hej hur mår du?');
  assert.equal(messagePreview('x'.repeat(200)).length, 120);
});

test('inbox ordering, subtitles and unread totals', () => {
  const base: Conversation = {
    id: 'a', barberId: 'b', customerId: 'c', status: 'accepted', mySide: 'barber', otherName: 'Oskar H.', otherAvatarUrl: '',
    lastMessage: 'Hej', lastMessageAt: '2026-12-04T10:00:00Z', lastSenderIsMe: false, unreadCount: 2, createdAt: '2026-12-04T09:00:00Z',
  };
  const list = sortInbox([
    { ...base, id: 'closed', status: 'declined', lastMessageAt: '2026-12-05T10:00:00Z' },
    { ...base, id: 'open' },
    { ...base, id: 'request', status: 'pending', lastMessageAt: '2026-12-01T10:00:00Z', unreadCount: 1 },
  ]);
  assert.deepEqual(list.map((c) => c.id), ['request', 'open', 'closed']);
  assert.equal(totalUnread(list), 3);
  assert.equal(conversationSubtitle(list[0]), 'Vill chatta: Hej');
  assert.equal(conversationSubtitle({ ...base, mySide: 'customer', status: 'pending' }), 'Väntar på svar från frisören');
  assert.equal(conversationSubtitle({ ...base, lastSenderIsMe: true }), 'Du: Hej');
  assert.equal(conversationSubtitle({ ...base, mySide: 'customer', status: 'declined' }), 'Frisören kan inte chatta just nu');
});

test('mergeMessages keeps order and drops duplicates', () => {
  const m = (id: string, at: string): ChatMessage => ({ id, conversationId: 'c', senderId: 's', body: id, mine: false, createdAt: at });
  const merged = mergeMessages([m('2', '2026-12-04T10:01:00Z'), m('1', '2026-12-04T10:00:00Z')], [m('2', '2026-12-04T10:01:00Z'), m('3', '2026-12-04T10:02:00Z')]);
  assert.deepEqual(merged.map((x) => x.id), ['1', '2', '3']);
});

test('chat notifications open the chat', () => {
  assert.deepEqual(notificationTarget({ type: 'chat_request', conversationId: 'k1' }, 'barber'), { pathname: '/chat/[id]', params: { id: 'k1' } });
  assert.deepEqual(notificationTarget({ type: 'chat_message' }, 'customer'), { pathname: '/messages' });
});

test('customer asks, barber decides, then they chat', async () => {
  __resetMockData();
  await rejects(api.requestChat(DEMO_BARBER_ID, 'Hej'), /Logga in/);

  await signIn(CUSTOMER);
  await rejects(api.requestChat(DEMO_BARBER_ID, '  '), /Kontrollera/);
  const c = await api.requestChat(DEMO_BARBER_ID, 'Hej! Klipper du lockigt hår?');
  assert.equal(c.status, 'pending');
  assert.equal(c.mySide, 'customer');
  assert.equal(c.otherName, 'Adam Lindqvist');
  await rejects(api.sendMessage(c.id, 'Hallå?'), /stängd/);
  await rejects(api.requestChat(DEMO_BARBER_ID, 'Igen'), /redan skickat/);
  await rejects(api.respondToChat(c.id, true), /behörighet/);

  await signIn(BARBER);
  const [request] = await api.getConversations();
  assert.equal(request.status, 'pending');
  assert.equal(request.mySide, 'barber');
  assert.equal(request.otherName, 'Oskar H.');
  assert.equal(request.unreadCount, 1);
  const notes = await api.getNotifications();
  assert.equal(notes[0].type, 'chat_request');
  assert.equal(notes[0].conversationId, c.id);
  assert.match(notes[0].body, /^Oskar H\.: Hej! Klipper du lockigt hår\?$/);
  await rejects(api.sendMessage(c.id, 'Hej'), /stängd/);

  assert.equal((await api.respondToChat(c.id, true)).status, 'accepted');
  await api.sendMessage(c.id, 'Ja, absolut!');
  await api.sendMessage(c.id, 'Välkommen in.');

  await signIn(CUSTOMER);
  const mine = await api.getNotifications();
  assert.equal(mine.filter((n) => n.type === 'chat_accepted').length, 1);
  assert.equal(mine.filter((n) => n.type === 'chat_message').length, 1, 'one message notification until read');
  assert.equal((await api.getConversation(c.id))?.unreadCount, 2);
  const msgs = await api.getMessages(c.id);
  assert.deepEqual(msgs.map((m) => [m.body, m.mine]), [['Hej! Klipper du lockigt hår?', true], ['Ja, absolut!', false], ['Välkommen in.', false]]);
  await api.markConversationRead(c.id);
  assert.equal((await api.getConversation(c.id))?.unreadCount, 0);
  assert.equal(await api.getUnreadCount(), 0);
  await api.sendMessage(c.id, 'Tack!');
  assert.equal((await api.requestChat(DEMO_BARBER_ID, 'Hej igen')).id, c.id, 'an open chat is reused');

  // The barber closes it: nobody can write and the customer cannot ask again.
  await signIn(BARBER);
  assert.equal((await api.respondToChat(c.id, false)).status, 'declined');
  await rejects(api.sendMessage(c.id, 'Efter'), /stängd/);
  await signIn(CUSTOMER);
  await rejects(api.sendMessage(c.id, 'Hallå?'), /stängd/);
  await rejects(api.requestChat(DEMO_BARBER_ID, 'Snälla'), /tackat nej/);
  assert.equal((await api.getConversation(c.id))?.status, 'declined');
  // The customer can still report the barber's message.
  await api.reportContent({ targetType: 'message', targetId: msgs[1].id, reason: 'spam' });
  await rejects(api.reportContent({ targetType: 'message', targetId: msgs[0].id, reason: 'spam' }), /kan inte längre anmälas/);
  await mockAuth.signOut();
});

test('declining a request tells the customer; barbers cannot ask', async () => {
  __resetMockData();
  await signIn(CUSTOMER);
  const c = await api.requestChat(DEMO_BARBER_ID, 'Hej');
  await signIn(BARBER);
  await api.respondToChat(c.id, false);
  await rejects(api.requestChat(DEMO_BARBER_ID, 'Hej mig'), /dig själv/);
  await signIn(CUSTOMER);
  assert.equal((await api.getNotifications())[0].type, 'chat_declined');
  // Others cannot see the chat.
  await signIn('admin@example.com');
  assert.equal(await api.getConversation(c.id), undefined);
  assert.deepEqual(await api.getConversations(), []);
  await mockAuth.signOut();
});
