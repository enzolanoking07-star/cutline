/** Shapes and helpers for sending Expo push notifications. Pure: unit-tested in Node. */

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  booking_id: string | null;
  barber_id: string | null;
  conversation_id?: string | null;
}

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  channelId: 'default';
  data: { notificationId: string; type: string; bookingId?: string; barberId?: string; conversationId?: string };
}

/** Accepts only the payload of a Database Webhook for INSERT on public.notifications. */
export function parseWebhook(payload: unknown): NotificationRecord | null {
  const p = payload as { type?: string; table?: string; schema?: string; record?: Partial<NotificationRecord> };
  if (!p || p.type !== 'INSERT' || p.table !== 'notifications' || (p.schema && p.schema !== 'public')) return null;
  const r = p.record;
  if (!r || typeof r.id !== 'string' || typeof r.user_id !== 'string' || typeof r.title !== 'string') return null;
  return {
    id: r.id,
    user_id: r.user_id,
    type: String(r.type ?? ''),
    title: r.title.slice(0, 80),
    body: String(r.body ?? '').slice(0, 300),
    booking_id: r.booking_id ?? null,
    barber_id: r.barber_id ?? null,
    conversation_id: typeof r.conversation_id === 'string' ? r.conversation_id : null,
  };
}

export function buildMessages(n: NotificationRecord, tokens: string[]): ExpoMessage[] {
  return tokens.map((to) => ({
    to,
    title: n.title,
    body: n.body,
    sound: 'default',
    channelId: 'default',
    data: { notificationId: n.id, type: n.type, ...(n.booking_id && { bookingId: n.booking_id }), ...(n.barber_id && { barberId: n.barber_id }), ...(n.conversation_id && { conversationId: n.conversation_id }) },
  }));
}

/** Tokens Expo reports as no longer valid (app uninstalled, etc.). */
export function deadTokens(messages: ExpoMessage[], tickets: { status: string; details?: { error?: string } }[]): string[] {
  return tickets.flatMap((t, i) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' && messages[i] ? [messages[i].to] : []));
}
