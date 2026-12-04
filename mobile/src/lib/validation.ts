/**
 * Client-side input validation for barber profile management.
 * The same constraints are enforced in Postgres (CHECK constraints) and RLS in Phase 4;
 * these exist for fast feedback, not security.
 */
export const LIMITS = {
  nameMax: 60,
  bioMax: 600,
  addressMax: 120,
  serviceNameMax: 50,
  priceMinKr: 50,
  priceMaxKr: 5000,
  durationMin: 10,
  durationMax: 240,
  specialtiesMax: 6,
} as const;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function validateTimeRange(start: string, end: string): string | undefined {
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) return 'Use HH:mm, e.g. 09:00';
  if (start >= end) return 'Closing time must be after opening time';
  return undefined;
}

export function validateService(input: { name: string; duration: string; price: string }) {
  const errors: Partial<Record<'name' | 'duration' | 'price', string>> = {};
  const name = input.name.trim();
  const duration = Number(input.duration);
  const price = Number(input.price.replace(',', '.'));
  if (name.length < 2 || name.length > LIMITS.serviceNameMax) errors.name = `2–${LIMITS.serviceNameMax} characters`;
  if (!Number.isInteger(duration) || duration < LIMITS.durationMin || duration > LIMITS.durationMax) {
    errors.duration = `Whole minutes, ${LIMITS.durationMin}–${LIMITS.durationMax}`;
  }
  if (!Number.isFinite(price) || price < LIMITS.priceMinKr || price > LIMITS.priceMaxKr) {
    errors.price = `${LIMITS.priceMinKr}–${LIMITS.priceMaxKr} kr`;
  }
  return { valid: Object.keys(errors).length === 0, errors, value: { name, durationMinutes: duration, priceMinor: Math.round(price * 100) } };
}

export function validateProfile(input: { displayName: string; bio: string; address: string; area: string; years: string }) {
  const errors: Partial<Record<keyof typeof input, string>> = {};
  if (input.displayName.trim().length < 2 || input.displayName.length > LIMITS.nameMax) errors.displayName = 'Enter your name';
  if (input.bio.length > LIMITS.bioMax) errors.bio = `Max ${LIMITS.bioMax} characters`;
  if (!input.address.trim()) errors.address = 'Required so customers can find you';
  if (!input.area.trim()) errors.area = 'Required';
  const y = Number(input.years);
  if (!Number.isInteger(y) || y < 0 || y > 60) errors.years = '0–60';
  return { valid: Object.keys(errors).length === 0, errors };
}

// ---------------------------------------------------------------------------
// Account fields (Supabase Auth enforces its own password policy as well)
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | undefined {
  const e = email.trim();
  if (!e) return 'Enter your email';
  if (e.length > 254 || !EMAIL_RE.test(e)) return 'Enter a valid email address';
  return undefined;
}

export function validatePassword(password: string): string | undefined {
  if (password.length < 8) return 'At least 8 characters';
  if (password.length > 72) return 'At most 72 characters';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Use both letters and numbers';
  return undefined;
}

export function validateFullName(name: string): string | undefined {
  const n = name.trim();
  if (n.length < 2 || n.length > 80) return '2–80 characters';
  return undefined;
}

export function validateCode(code: string): string | undefined {
  return /^\d{6}$/.test(code.trim()) ? undefined : 'Enter the 6-digit code';
}

export function validatePhone(phone: string): string | undefined {
  const p = phone.trim();
  if (!p) return undefined; // optional
  return /^\+?[\d\s-]{7,20}$/.test(p) ? undefined : 'Enter a valid phone number';
}

export const REVIEW_COMMENT_MAX = 1000;
export const REVIEW_REPLY_MAX = 500;
export const REPORT_DETAILS_MAX = 1000;

export function validateReview(rating: number, comment: string): { rating?: string; comment?: string } {
  const errors: { rating?: string; comment?: string } = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Tap a star to rate your visit.';
  if (comment.trim().length > REVIEW_COMMENT_MAX) errors.comment = `Keep it under ${REVIEW_COMMENT_MAX} characters.`;
  return errors;
}

export function validateReply(reply: string): string | undefined {
  if (reply.trim().length > REVIEW_REPLY_MAX) return `Keep it under ${REVIEW_REPLY_MAX} characters.`;
  return undefined;
}
