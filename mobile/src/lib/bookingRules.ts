import type { Booking, BookingStatus, UserRole } from '@/types/models';

/**
 * Platform booking rules. Mirrored server-side (the server is the source of truth);
 * the client uses them to show or hide actions and to explain the policy.
 */
export const FREE_CANCELLATION_HOURS = 24;

const ACTIVE: BookingStatus[] = ['pending', 'confirmed'];

export function isUpcoming(b: Booking, now = new Date()): boolean {
  return ACTIVE.includes(b.status) && new Date(b.startsAt).getTime() > now.getTime();
}

export interface CancellationCheck {
  allowed: boolean;
  /** True when inside the late-cancellation window (may incur a fee once payments exist). */
  late: boolean;
  reason?: string;
}

export function canCancel(b: Booking, role: UserRole, now = new Date()): CancellationCheck {
  if (!isUpcoming(b, now)) return { allowed: false, late: false, reason: 'This booking can no longer be cancelled.' };
  const hoursLeft = (new Date(b.startsAt).getTime() - now.getTime()) / 3_600_000;
  const late = hoursLeft < FREE_CANCELLATION_HOURS;
  if (role === 'barber' && b.status === 'pending') {
    return { allowed: false, late, reason: 'Reject the request instead of cancelling it.' };
  }
  return { allowed: true, late };
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'Awaiting barber',
  confirmed: 'Confirmed',
  rejected: 'Declined',
  cancelled_by_customer: 'Cancelled',
  cancelled_by_barber: 'Cancelled by barber',
  completed: 'Completed',
  no_show: 'No-show',
};
