import type { ChatMessage, Conversation } from '@/types/models';

/** Same limits as the database (migration 016 and the messages table). */
export const CHAT_REQUEST_MAX = 500;
export const CHAT_MESSAGE_MAX = 2000;
/** How often an open chat checks for new messages. */
export const CHAT_POLL_MS = 4000;
/** How often the inbox and the unread badge refresh while visible. */
export const INBOX_POLL_MS = 20_000;

export function validateChatText(text: string, max: number): string | undefined {
  const t = text.trim();
  if (!t) return 'Skriv ett meddelande.';
  if (t.length > max) return `Meddelandet får vara högst ${max.toLocaleString('sv-SE')} tecken.`;
  return undefined;
}

/** What the inbox shows under the name. */
export function conversationSubtitle(c: Conversation): string {
  if (c.status === 'pending') {
    return c.mySide === 'barber' ? `Vill chatta: ${c.lastMessage ?? ''}`.trim() : 'Väntar på svar från frisören';
  }
  if (c.status === 'declined') return c.mySide === 'barber' ? 'Stängd' : 'Frisören kan inte chatta just nu';
  if (!c.lastMessage) return 'Säg hej!';
  return c.lastSenderIsMe ? `Du: ${c.lastMessage}` : c.lastMessage;
}

/** Barber inbox: requests first, then open chats, then closed ones; newest first within each. */
export function sortInbox(list: Conversation[]): Conversation[] {
  const rank = (c: Conversation) => (c.status === 'pending' && c.mySide === 'barber' ? 0 : c.status === 'declined' ? 2 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b) || b.lastMessageAt.localeCompare(a.lastMessageAt));
}

export const totalUnread = (list: Conversation[]) => list.reduce((n, c) => n + (c.status === 'declined' ? 0 : c.unreadCount), 0);

/** "14:05" today, otherwise "3 dec 14:05". */
export function messageTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })} ${time}`;
}

/** Merges polled messages into what is on screen without duplicates, oldest first. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
