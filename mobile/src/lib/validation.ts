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
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) return 'Använd TT:MM, t.ex. 09:00';
  if (start >= end) return 'Stängningstiden måste vara efter öppningstiden';
  return undefined;
}

export function validateService(input: { name: string; duration: string; price: string }) {
  const errors: Partial<Record<'name' | 'duration' | 'price', string>> = {};
  const name = input.name.trim();
  const duration = Number(input.duration);
  const price = Number(input.price.replace(',', '.'));
  if (name.length < 2 || name.length > LIMITS.serviceNameMax) errors.name = `2–${LIMITS.serviceNameMax} tecken`;
  if (!Number.isInteger(duration) || duration < LIMITS.durationMin || duration > LIMITS.durationMax) {
    errors.duration = `Hela minuter, ${LIMITS.durationMin}–${LIMITS.durationMax}`;
  }
  if (!Number.isFinite(price) || price < LIMITS.priceMinKr || price > LIMITS.priceMaxKr) {
    errors.price = `${LIMITS.priceMinKr}–${LIMITS.priceMaxKr} kr`;
  }
  return { valid: Object.keys(errors).length === 0, errors, value: { name, durationMinutes: duration, priceMinor: Math.round(price * 100) } };
}

/** The "Om dig" part of a barber profile. */
export function validateAbout(input: { displayName: string; bio: string; years: string }) {
  const errors: Partial<Record<keyof typeof input, string>> = {};
  if (input.displayName.trim().length < 2 || input.displayName.length > LIMITS.nameMax) errors.displayName = 'Ange ditt namn';
  if (input.bio.length > LIMITS.bioMax) errors.bio = `Högst ${LIMITS.bioMax} tecken`;
  const y = Number(input.years);
  if (!Number.isInteger(y) || y < 0 || y > 60) errors.years = '0–60';
  return { valid: Object.keys(errors).length === 0, errors };
}

/** Where the barber works. Without a city, the area is required instead. */
export function validatePlace(input: { address: string; area: string; city?: string }) {
  const errors: Partial<Record<keyof typeof input, string>> = {};
  if (!input.address.trim()) errors.address = 'Krävs för att kunderna ska hitta dig';
  if (input.area.trim().length > 60) errors.area = 'Högst 60 tecken';
  if (input.city !== undefined) {
    if (!input.city.trim()) errors.city = 'Skriv vilken stad salongen ligger i';
    else if (input.city.trim().length > 60) errors.city = 'Högst 60 tecken';
  } else if (!input.area.trim()) errors.area = 'Obligatoriskt';
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateProfile(input: { displayName: string; bio: string; address: string; area: string; years: string; city?: string }) {
  const errors = { ...validateAbout(input).errors, ...validatePlace(input).errors };
  return { valid: Object.keys(errors).length === 0, errors };
}

// ---------------------------------------------------------------------------
// Account fields (Supabase Auth enforces its own password policy as well)
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | undefined {
  const e = email.trim();
  if (!e) return 'Ange din e-post';
  if (e.length > 254 || !EMAIL_RE.test(e)) return 'Ange en giltig e-postadress';
  return undefined;
}

export function validatePassword(password: string): string | undefined {
  if (password.length < 8) return 'Minst 8 tecken';
  if (password.length > 72) return 'Högst 72 tecken';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Använd både bokstäver och siffror';
  return undefined;
}

export function validateFullName(name: string): string | undefined {
  const n = name.trim();
  if (n.length < 2 || n.length > 80) return '2–80 tecken';
  return undefined;
}

export function validateCode(code: string): string | undefined {
  return /^\d{6}$/.test(code.trim()) ? undefined : 'Ange den sexsiffriga koden';
}

export function validatePhone(phone: string): string | undefined {
  const p = phone.trim();
  if (!p) return undefined; // optional
  return /^\+?[\d\s-]{7,20}$/.test(p) ? undefined : 'Ange ett giltigt telefonnummer';
}

export const REVIEW_COMMENT_MAX = 1000;
export const REVIEW_REPLY_MAX = 500;
export const REPORT_DETAILS_MAX = 1000;

export function validateReview(rating: number, comment: string): { rating?: string; comment?: string } {
  const errors: { rating?: string; comment?: string } = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Tryck på en stjärna för att betygsätta besöket.';
  if (comment.trim().length > REVIEW_COMMENT_MAX) errors.comment = `Håll dig under ${REVIEW_COMMENT_MAX} tecken.`;
  return errors;
}

export function validateReply(reply: string): string | undefined {
  if (reply.trim().length > REVIEW_REPLY_MAX) return `Håll dig under ${REVIEW_REPLY_MAX} tecken.`;
  return undefined;
}
