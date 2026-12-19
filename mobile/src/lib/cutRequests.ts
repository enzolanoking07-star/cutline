import type { CutRequestStatus, NewCutRequest } from '@/types/models';
import { homeAddressError } from './serviceLocations';

/** Limits mirrored from migration 022 (the server checks them again). */
export const CUT_REQUEST = {
  budgetMinKr: 50,
  budgetMaxKr: 3000,
  daysAhead: 30,
  maxOpen: 3,
  noteMax: 200,
} as const;

/** "2026-12-24" for a local calendar day. */
export function todayKey(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Local Date for a "YYYY-MM-DD" key (midnight). */
export function dateFromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Open and its day has not passed. */
export function isRequestOpen(r: { status: string; wantedDate: string }, now: Date = new Date()): boolean {
  return r.status === 'open' && r.wantedDate >= todayKey(now);
}

/** Whole kronor typed by a person -> minor units, or null when it is not a number. */
export function parseKr(text: string): number | null {
  const t = text.replace(/\s|kr/gi, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

export function budgetError(minor: number | null): string | null {
  if (minor == null) return 'Skriv ett belopp i kronor, till exempel 250.';
  if (minor < CUT_REQUEST.budgetMinKr * 100 || minor > CUT_REQUEST.budgetMaxKr * 100) {
    return `Mellan ${CUT_REQUEST.budgetMinKr} och ${CUT_REQUEST.budgetMaxKr.toLocaleString('sv-SE')} kr.`;
  }
  return null;
}

/** First problem with a new request, or null when it can be sent. */
export function cutRequestError(input: NewCutRequest, now: Date = new Date()): string | null {
  const b = budgetError(input.budgetMinor);
  if (b) return b;
  const today = todayKey(now);
  const last = todayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + CUT_REQUEST.daysAhead));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.wantedDate) || input.wantedDate < today || input.wantedDate > last) {
    return `Välj en dag inom ${CUT_REQUEST.daysAhead} dagar.`;
  }
  if (input.area.trim().length < 2) return 'Skriv vilket område, till exempel Södermalm.';
  if (input.city.trim().length < 2) return 'Skriv vilken stad.';
  if ((input.note?.trim().length ?? 0) > CUT_REQUEST.noteMax) return `Högst ${CUT_REQUEST.noteMax} tecken.`;
  if (input.locationType === 'customer_home') return homeAddressError(input.address ?? '');
  return null;
}

/** "14:30" -> ISO time on that local day, or null when the time is not valid. */
export function startsAtOn(dateKey: string, hhmm: string): string | null {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const d = dateFromKey(dateKey);
  d.setHours(h, min, 0, 0);
  return d.toISOString();
}

export const REQUEST_STATUS_LABEL: Record<CutRequestStatus, string> = {
  open: 'Öppen',
  booked: 'Bokad',
  cancelled: 'Borttagen',
  expired: 'Har gått ut',
};

/** "tor 24 dec" */
export function dayLabel(key: string): string {
  return dateFromKey(key).toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
}
