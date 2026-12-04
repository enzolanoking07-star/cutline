import type { Booking } from '@/types/models';

/**
 * Earnings preview. Commission is applied server-side once Stripe Connect is integrated
 * (Phase 11); this only estimates figures for the dashboard. No money moves in the app today.
 */
export const PLATFORM_COMMISSION_RATE = 0.15;

export interface EarningsSummary {
  grossMinor: number;
  commissionMinor: number;
  netMinor: number;
  completedCount: number;
  /** Confirmed but not yet performed this month. */
  expectedMinor: number;
}

export function monthlyEarnings(bookings: Booking[], now = new Date()): EarningsSummary {
  const inMonth = (iso: string) => {
    const d = new Date(iso);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  };
  const completed = bookings.filter((b) => b.status === 'completed' && inMonth(b.startsAt));
  const grossMinor = completed.reduce((s, b) => s + b.priceMinor, 0);
  const commissionMinor = Math.round(grossMinor * PLATFORM_COMMISSION_RATE);
  const expectedMinor = bookings
    .filter((b) => b.status === 'confirmed' && inMonth(b.startsAt) && new Date(b.startsAt) > now)
    .reduce((s, b) => s + b.priceMinor, 0);
  return { grossMinor, commissionMinor, netMinor: grossMinor - commissionMinor, completedCount: completed.length, expectedMinor };
}
