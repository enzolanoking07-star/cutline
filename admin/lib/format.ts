const TZ = 'Europe/Stockholm';

/** 35000 -> "350 kr" (amounts are stored in öre). */
export function formatSek(minor: number): string {
  const kr = minor / 100;
  return `${new Intl.NumberFormat('sv-SE', { maximumFractionDigits: Number.isInteger(kr) ? 0 : 2 }).format(kr)} kr`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '–';
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '–';
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}

/** Platform commission (15%) on completed bookings, in öre. */
export const COMMISSION_RATE = 0.15;
export const commissionMinor = (grossMinor: number) => Math.round(grossMinor * COMMISSION_RATE);

/** Storage path ("portfolio/<user>/x.jpg") or absolute URL -> displayable URL. */
export function mediaUrl(value: string | null | undefined, supabaseUrl: string | undefined): string | null {
  if (!value) return null;
  if (/^https:\/\//.test(value)) return value;
  if (!supabaseUrl || !/^(avatars|portfolio)\/[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/.test(value)) return null;
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${value}`;
}

export const STATUS_LABEL: Record<string, string> = {
  pending_review: 'Pending review',
  active: 'Active',
  suspended: 'Suspended',
  pending: 'Pending',
  confirmed: 'Confirmed',
  rejected: 'Declined',
  cancelled_by_customer: 'Cancelled (customer)',
  cancelled_by_barber: 'Cancelled (barber)',
  completed: 'Completed',
  no_show: 'No-show',
  open: 'Open',
  reviewing: 'In review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
};

export const REASON_LABEL: Record<string, string> = {
  spam: 'Spam',
  offensive: 'Offensive',
  fake: 'Fake / misleading',
  inappropriate_photo: 'Inappropriate photo',
  scam: 'Scam / fraud',
  other: 'Other',
};
