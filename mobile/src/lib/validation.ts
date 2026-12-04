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
