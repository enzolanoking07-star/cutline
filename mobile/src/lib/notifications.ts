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
  ctx: { booking?: Booking; barberName?: string; customerName?: string },
): { title: string; body: string } {
  const b = ctx.booking;
  const at = b ? formatDateTime(b.startsAt) : '';
  const barber = ctx.barberName ?? 'Your barber';
  const who = ctx.customerName ? shortName(ctx.customerName) : 'A customer';
  switch (type) {
    case 'booking_requested':
      return { title: 'New booking request', body: `${who} · ${b?.serviceName ?? ''} · ${at}` };
    case 'booking_confirmed':
      return { title: 'Booking confirmed', body: `${barber} confirmed ${b?.serviceName ?? 'your booking'} · ${at}` };
    case 'booking_declined':
      return { title: 'Request declined', body: `${barber} can't take ${at}. Try another time.` };
    case 'booking_expired':
      return { title: 'Request expired', body: `${barber} didn't reply in time. Your ${at} request was released.` };
    case 'booking_cancelled':
      return { title: 'Booking cancelled', body: `${b?.serviceName ?? 'Appointment'} · ${at} was cancelled.` };
    case 'booking_reminder':
      return { title: 'Reminder: appointment soon', body: `${barber} · ${at}` };
    case 'review_request':
      return { title: 'How was your cut?', body: `Rate ${barber} to help others find great barbers.` };
    case 'review_received':
      return { title: 'New review', body: 'A customer reviewed your work.' };
    case 'review_reply':
      return { title: `${barber} replied to your review`, body: 'Tap to read the reply.' };
    case 'barber_approved':
      return { title: 'Your profile is live', body: 'Customers can now find and book you on Cutline.' };
    case 'barber_suspended':
      return { title: 'Your profile is paused', body: 'Your profile is hidden from customers. Contact support for details.' };
  }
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
  | { pathname: '/barber/[id]'; params: { id: string } };

/** Where tapping a notification (in-app or push) should take the user. */
export function notificationTarget(n: Pick<AppNotification, 'type' | 'bookingId' | 'barberId'>, role: UserRole): NotificationTarget | null {
  switch (n.type) {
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
  }
}

/** Compact relative time: "now", "5m", "3h", "2d", then a date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  return new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short' });
}

/** True when a confirmed booking has started and the barber can record the outcome. */
export function canRecordOutcome(b: Pick<Booking, 'status' | 'startsAt'>, now = Date.now()): boolean {
  return b.status === 'confirmed' && new Date(b.startsAt).getTime() <= now;
}
