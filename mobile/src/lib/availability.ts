import type { Booking, BookingStatus, TimeSlot, WorkingHours } from '@/types/models';

/**
 * Slot generation. This is pure logic so the same rules can run on the server
 * (Supabase Edge Function / Postgres function) where booking creation is validated.
 * The client only uses it to *display* options; it never decides whether a booking is valid.
 */

export const SLOT_STEP_MINUTES = 15;
/** Customers cannot book a slot starting sooner than this. */
export const MIN_LEAD_TIME_MINUTES = 60;

/** Statuses that occupy the barber's calendar. */
export const BLOCKING_STATUSES: BookingStatus[] = ['pending', 'confirmed'];

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function getSlotsForDay(params: {
  date: Date;
  durationMinutes: number;
  workingHours: WorkingHours[];
  bookings: Booking[];
  now?: Date;
}): TimeSlot[] {
  const { date, durationMinutes, workingHours, bookings, now = new Date() } = params;
  const hours = workingHours.find((w) => w.weekday === date.getDay());
  if (!hours) return [];

  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const open = toMinutes(hours.start);
  const close = toMinutes(hours.end);
  const earliest = now.getTime() + MIN_LEAD_TIME_MINUTES * 60_000;

  const busy = bookings
    .filter((b) => BLOCKING_STATUSES.includes(b.status))
    .map((b) => [new Date(b.startsAt).getTime(), new Date(b.endsAt).getTime()] as const);

  const slots: TimeSlot[] = [];
  for (let m = open; m + durationMinutes <= close; m += SLOT_STEP_MINUTES) {
    const start = dayStart.getTime() + m * 60_000;
    const end = start + durationMinutes * 60_000;
    const available = start >= earliest && !busy.some(([bs, be]) => overlaps(start, end, bs, be));
    slots.push({ startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), available });
  }
  return slots;
}

/** First bookable slot within the next `days` days, used for "next available" badges. */
export function findNextAvailable(params: {
  durationMinutes: number;
  workingHours: WorkingHours[];
  bookings: Booking[];
  days?: number;
  now?: Date;
}): string | undefined {
  const { days = 14, now = new Date(), ...rest } = params;
  for (let i = 0; i < days; i++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const slot = getSlotsForDay({ ...rest, date, now }).find((s) => s.available);
    if (slot) return slot.startsAt;
  }
  return undefined;
}
