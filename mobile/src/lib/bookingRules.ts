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
  if (!isUpcoming(b, now)) return { allowed: false, late: false, reason: 'Bokningen kan inte längre avbokas.' };
  const hoursLeft = (new Date(b.startsAt).getTime() - now.getTime()) / 3_600_000;
  const late = hoursLeft < FREE_CANCELLATION_HOURS;
  if (role === 'barber' && b.status === 'pending') {
    return { allowed: false, late, reason: 'Avböj förfrågan i stället för att avboka den.' };
  }
  return { allowed: true, late };
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'Väntar på frisören',
  confirmed: 'Bekräftad',
  rejected: 'Avböjd',
  cancelled_by_customer: 'Avbokad',
  cancelled_by_barber: 'Avbokad av frisören',
  completed: 'Genomförd',
  no_show: 'Uteblev',
};
