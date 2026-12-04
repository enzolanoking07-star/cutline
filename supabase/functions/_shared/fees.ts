/** Platform commission on each booking paid by card. */
export const PLATFORM_FEE_PERCENT = 15;

/**
 * Application fee in minor units (öre), rounded half up, computed with integers only.
 * 35000 öre (350 kr) -> 5250 öre (52.50 kr).
 */
export function applicationFeeMinor(amountMinor: number): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error('invalid_amount');
  return Math.floor((amountMinor * PLATFORM_FEE_PERCENT + 50) / 100);
}

/** Stripe's minimum charge for SEK is 3.00 kr. */
export const MIN_CHARGE_SEK_MINOR = 300;
