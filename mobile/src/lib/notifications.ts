import type { AppNotification, Booking, NotificationType, UserRole } from '@/types/models';
import { formatDateTime } from './format';

/** Unread count polling interval while the app is in the foreground. */
export const UNREAD_POLL_MS = 60_000;

/**
 * Demo-mode copy for notifications. In Supabase mode the same texts are written by the
 * database triggers (migration 008); keep them in sync.
 */
export function notificationCopy(
  type: NotificationType,
  ctx: { booking?: Booking; barberName?: string; customerName?: string; message?: string },
): { title: string; body: string } {
  const b = ctx.booking;
  const at = b ? formatDateTime(b.startsAt) : '';
  const barber = ctx.barberName ?? 'Din frisör';
  const who = ctx.customerName ? shortName(ctx.customerName) : 'En kund';
  switch (type) {
    case 'booking_requested':
      return { title: 'Ny bokningsförfrågan', body: `${who} · ${b?.serviceName ?? ''} · ${at}` };
    case 'booking_confirmed':
      return { title: 'Bokningen är bekräftad', body: `${barber} bekräftade ${b?.serviceName ?? 'din bokning'} · ${at}` };
    case 'booking_declined':
      return { title: 'Förfrågan avböjd', body: `${barber} kan inte ta ${at}. Prova en annan tid.` };
    case 'booking_expired':
      return { title: 'Förfrågan har gått ut', body: `${barber} svarade inte i tid. Din förfrågan för ${at} har släppts.` };
    case 'booking_cancelled':
      return { title: 'Bokning avbokad', body: `${b?.serviceName ?? 'Tiden'} · ${at} har avbokats.` };
    case 'booking_reminder':
      return { title: 'Påminnelse: snart dags', body: `${barber} · ${at}` };
    case 'review_request':
      return { title: 'Hur blev klippningen?', body: `Betygsätt ${barber} och hjälp andra att hitta bra frisörer.` };
    case 'review_received':
      return { title: 'Ny recension', body: 'En kund har recenserat ditt arbete.' };
    case 'review_reply':
      return { title: `${barber} svarade på din recension`, body: 'Tryck för att läsa svaret.' };
    case 'barber_approved':
      return { title: 'Din profil är publicerad', body: 'Kunder kan nu hitta och boka dig på Cutline.' };
    case 'barber_suspended':
      return { title: 'Din profil är pausad', body: 'Din profil är dold för kunder. Kontakta supporten för mer information.' };
    case 'chat_request':
      return { title: 'Ny chattförfrågan', body: `${who}: ${messagePreview(ctx.message ?? '')}` };
    case 'chat_accepted':
      return { title: 'Chattförfrågan godkänd', body: `${barber} har godkänt din förfrågan. Nu kan ni skriva till varandra.` };
    case 'chat_declined':
      return { title: 'Chattförfrågan nekad', body: `${barber} kan inte chatta just nu. Du kan fortfarande boka en tid.` };
    case 'cut_offer':
      return { title: 'Nytt svar på din förfrågan', body: `${barber} kan ta den${b ? ` · ${at}` : ''}` };
    case 'cut_offer_accepted':
      return { title: 'Kunden valde dig', body: `${who} · ${b?.serviceName ?? ''} · ${at}` };
    case 'chat_message':
      return { title: `Nytt meddelande från ${ctx.customerName ? who : barber}`, body: messagePreview(ctx.message ?? '') };
  }
}

const BARBER_ONLY: NotificationType[] = [
  'booking_requested', 'review_received', 'barber_approved', 'barber_suspended', 'chat_request', 'cut_offer_accepted',
];
const CUSTOMER_ONLY: NotificationType[] = [
  'booking_confirmed', 'booking_declined', 'booking_expired', 'booking_reminder',
  'review_request', 'review_reply', 'chat_accepted', 'chat_declined', 'cut_offer',
];
const ALL_TYPES: NotificationType[] = [...BARBER_ONLY, ...CUSTOMER_ONLY, 'booking_cancelled', 'chat_message'];

/**
 * Notification types that belong to a role. An account that switched from barber to
 * customer (or back) keeps its old notifications; they are hidden, not deleted.
 */
export function notificationTypesFor(role: UserRole | undefined): NotificationType[] {
  if (role === 'customer') return ALL_TYPES.filter((t) => !BARBER_ONLY.includes(t));
  if (role === 'barber') return ALL_TYPES.filter((t) => !CUSTOMER_ONLY.includes(t));
  return ALL_TYPES;
}

/** One line, at most 120 characters (matches public._message_preview). */
export function messagePreview(body: string): string {
  const t = body.replace(/\s+/g, ' ').trim();
  return t.length > 120 ? `${t.slice(0, 119)}…` : t;
}

/** "Erik Svensson" -> "Erik S." (matches public.short_display_name). */
export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export type NotificationTarget =
  | { pathname: '/bookings' }
  | { pathname: '/schedule' }
  | { pathname: '/dashboard' }
  | { pathname: '/my-reviews' }
  | { pathname: '/review/[bookingId]'; params: { bookingId: string } }
  | { pathname: '/barber/[id]'; params: { id: string } }
  | { pathname: '/chat/[id]'; params: { id: string } }
  | { pathname: '/messages' }
  | { pathname: '/requests' };

/** Where tapping a notification (in-app or push) should take the user. */
export function notificationTarget(
  n: Pick<AppNotification, 'type' | 'bookingId' | 'barberId' | 'conversationId'>,
  role: UserRole,
): NotificationTarget | null {
  switch (n.type) {
    case 'chat_request':
    case 'chat_accepted':
    case 'chat_declined':
    case 'chat_message':
      return n.conversationId ? { pathname: '/chat/[id]', params: { id: n.conversationId } } : { pathname: '/messages' };
    case 'cut_offer':
      return role === 'customer' ? { pathname: '/requests' } : null;
    case 'review_request':
      return n.bookingId ? { pathname: '/review/[bookingId]', params: { bookingId: n.bookingId } } : { pathname: '/bookings' };
    case 'review_reply':
      return n.barberId ? { pathname: '/barber/[id]', params: { id: n.barberId } } : null;
    case 'review_received':
      return role === 'barber' ? { pathname: '/my-reviews' } : null;
    case 'barber_approved':
    case 'barber_suspended':
      return role === 'barber' ? { pathname: '/dashboard' } : null;
    default:
      return role === 'barber' ? { pathname: '/schedule' } : { pathname: '/bookings' };
  }
}

export function notificationIcon(type: NotificationType): string {
  switch (type) {
    case 'booking_requested':
      return 'calendar-outline';
    case 'booking_confirmed':
      return 'checkmark-circle-outline';
    case 'booking_declined':
    case 'booking_expired':
    case 'booking_cancelled':
      return 'close-circle-outline';
    case 'booking_reminder':
      return 'alarm-outline';
    case 'review_request':
    case 'review_received':
    case 'review_reply':
      return 'star-outline';
    case 'barber_approved':
      return 'sparkles-outline';
    case 'barber_suspended':
      return 'pause-circle-outline';
    case 'chat_request':
    case 'chat_accepted':
    case 'chat_message':
      return 'chatbubble-ellipses-outline';
    case 'chat_declined':
      return 'chatbubble-outline';
    case 'cut_offer':
      return 'pricetag-outline';
    case 'cut_offer_accepted':
      return 'checkmark-circle-outline';
  }
}

/** Compact relative time: "now", "5m", "3h", "2d", then a date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'nu';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} d`;
  return new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
}

/** True when a confirmed booking has started and the barber can record the outcome. */
export function canRecordOutcome(b: Pick<Booking, 'status' | 'startsAt'>, now = Date.now()): boolean {
  return b.status === 'confirmed' && new Date(b.startsAt).getTime() <= now;
}
