import type { BarberListItem } from '@/types/models';

/**
 * Fair ranking.
 *
 * A raw average rewards barbers with one 5-star review and punishes new barbers
 * with none. We use a Bayesian average: every barber starts with PRIOR_WEIGHT
 * "virtual" reviews at the platform mean, so the score moves toward the real
 * average as genuine reviews accumulate. A new barber therefore starts at the
 * platform mean (not zero) and is not buried in results.
 *
 * Relevance also blends proximity and availability, and new barbers receive a
 * small, time-limited exposure boost so customers can discover them.
 */
export const PLATFORM_MEAN_RATING = 4.5;
export const PRIOR_WEIGHT = 8;
export const NEW_BARBER_DAYS = 45;

export function bayesianRating(avg: number, count: number): number {
  return (PRIOR_WEIGHT * PLATFORM_MEAN_RATING + avg * count) / (PRIOR_WEIGHT + count);
}

export function relevanceScore(b: BarberListItem): number {
  const rating = bayesianRating(b.ratingAverage, b.ratingCount) / 5; // 0..1
  const proximity = 1 / (1 + b.distanceKm / 3); // 1 at 0 km, 0.5 at 3 km
  const hoursUntilFree = b.nextAvailable
    ? Math.max(0, (new Date(b.nextAvailable).getTime() - Date.now()) / 3_600_000)
    : 24 * 14;
  const availability = 1 / (1 + hoursUntilFree / 24);
  const newBoost = b.isNew ? 0.05 : 0;
  const level = ((b.level ?? 1) - 1) / 4; // 0..1, see lib/levels
  return rating * 0.4 + proximity * 0.27 + availability * 0.18 + level * 0.1 + newBoost;
}

export function isNewBarber(createdAt: string, now = new Date()): boolean {
  return now.getTime() - new Date(createdAt).getTime() < NEW_BARBER_DAYS * 86_400_000;
}
