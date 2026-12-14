/**
 * Monthly billing: barbers pay a fixed fee per NEW customer that Cutline brought them
 * (a customer's first completed visit with that barber). Returning customers are free.
 * The database decides which visits count (admin_billing_lines); this file only parses
 * inputs and groups the lines into one invoice row per barber.
 */

export const DEFAULT_FEE_KR = 50;
export const MAX_FEE_KR = 1000;

export interface BillingLine {
  booking_id: string;
  starts_at: string;
  barber_id: string;
  barber_name: string;
  barber_email: string | null;
  customer_name: string | null;
  service_name: string;
  price_minor: number;
}

export interface BarberInvoice {
  barberId: string;
  barberName: string;
  email: string | null;
  lines: BillingLine[];
  newCustomers: number;
  feeMinor: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12" → first day of that month (YYYY-MM-01); anything else → the current month in Sweden. */
export function parseMonth(value: string | string[] | undefined, now = new Date()): string {
  const v = Array.isArray(value) ? value[0] : value;
  const m = /^(\d{4})-(\d{2})$/.exec(v ?? '');
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (year >= 2024 && year <= 2100 && month >= 1 && month <= 12) return `${m[1]}-${m[2]}-01`;
  }
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit' }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')!.value;
  const mo = parts.find((p) => p.type === 'month')!.value;
  return `${y}-${mo}-01`;
}

/** Shifts "YYYY-MM-01" by whole months and returns "YYYY-MM" for links. */
export function shiftMonth(monthStart: string, delta: number): string {
  const [y, m] = monthStart.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Fee per new customer in kr: a whole number 0–1000, else the default. */
export function parseFeeKr(value: string | string[] | undefined): number {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !/^\d{1,4}$/.test(v)) return DEFAULT_FEE_KR;
  const n = Number(v);
  return n <= MAX_FEE_KR ? n : DEFAULT_FEE_KR;
}

export function groupInvoices(lines: BillingLine[], feeKr: number): BarberInvoice[] {
  const byBarber = new Map<string, BarberInvoice>();
  for (const l of lines) {
    let inv = byBarber.get(l.barber_id);
    if (!inv) {
      inv = { barberId: l.barber_id, barberName: l.barber_name, email: l.barber_email, lines: [], newCustomers: 0, feeMinor: 0 };
      byBarber.set(l.barber_id, inv);
    }
    inv.lines.push(l);
    inv.newCustomers += 1;
    inv.feeMinor += feeKr * 100;
  }
  return [...byBarber.values()].sort((a, b) => b.feeMinor - a.feeMinor || a.barberName.localeCompare(b.barberName, 'sv'));
}

/** Month name for headings, e.g. "December 2026". */
export function monthLabel(monthStart: string): string {
  const [y, m] = monthStart.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}
