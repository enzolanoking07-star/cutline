/**
 * Barber levels (1–5).
 *
 * Points come only from what happens inside Cutline, so keeping bookings in the app pays off:
 * completed visits, returning customers and good reviews add points; cancelling confirmed
 * bookings, poor reviews and upheld reports take points away. The top levels also need a
 * solid rating from enough reviews, so volume alone cannot buy them.
 *
 * The server computes the real level (supabase/migrations/*_barber_levels.sql, function
 * public._level_for). Keep these numbers in sync with it.
 */

export interface LevelStats {
  completed: number;
  /** Customers with at least two completed visits. */
  repeatCustomers: number;
  fiveStar: number;
  fourStar: number;
  /** Reviews of 1 or 2 stars. */
  lowStar: number;
  /** Confirmed bookings the barber cancelled. */
  barberCancellations: number;
  /** Reports against the barber that an admin upheld. */
  upheldReports: number;
  ratingAverage: number;
  ratingCount: number;
}

export const POINTS = {
  completed: 10,
  repeatCustomer: 20,
  fiveStar: 5,
  fourStar: 2,
  lowStar: -10,
  barberCancellation: -15,
  upheldReport: -50,
} as const;

export interface LevelInfo {
  level: 1 | 2 | 3 | 4 | 5;
  name: string;
  /** Points needed to reach this level. */
  minPoints: number;
  /** Rating needed to reach this level (with at least `minReviews` reviews). */
  minRating?: number;
  minReviews?: number;
  /** Shown on cards and the profile from this level. */
  badge?: string;
}

export const LEVELS: readonly LevelInfo[] = [
  { level: 1, name: 'Ny', minPoints: 0 },
  { level: 2, name: 'Etablerad', minPoints: 100 },
  { level: 3, name: 'Erfaren', minPoints: 300 },
  { level: 4, name: 'Populär', minPoints: 700, minRating: 4.3, minReviews: 5, badge: 'Populär' },
  { level: 5, name: 'Rekommenderad', minPoints: 1500, minRating: 4.6, minReviews: 15, badge: 'Rekommenderad' },
];

export function levelPoints(s: LevelStats): number {
  const p =
    s.completed * POINTS.completed +
    s.repeatCustomers * POINTS.repeatCustomer +
    s.fiveStar * POINTS.fiveStar +
    s.fourStar * POINTS.fourStar +
    s.lowStar * POINTS.lowStar +
    s.barberCancellations * POINTS.barberCancellation +
    s.upheldReports * POINTS.upheldReport;
  return Math.max(0, p);
}

function meets(l: LevelInfo, points: number, ratingAverage: number, ratingCount: number) {
  return points >= l.minPoints && (l.minRating === undefined || (ratingCount >= (l.minReviews ?? 0) && ratingAverage >= l.minRating));
}

export function levelFor(points: number, ratingAverage: number, ratingCount: number): LevelInfo['level'] {
  let level: LevelInfo['level'] = 1;
  for (const l of LEVELS) if (meets(l, points, ratingAverage, ratingCount)) level = l.level;
  return level;
}

export function levelInfo(level: number | undefined): LevelInfo {
  return LEVELS[Math.min(5, Math.max(1, Math.round(level ?? 1))) - 1];
}

/** Badge text for cards and profiles, or undefined below level 4. */
export function levelBadge(level: number | undefined): string | undefined {
  return levelInfo(level).badge;
}

export interface LevelProgress {
  points: number;
  level: LevelInfo;
  next?: LevelInfo;
  /** 0..1 towards the next level's points (1 at the top level). */
  fraction: number;
  /** Short, concrete steps towards the next level, in Swedish. */
  tips: string[];
}

export function levelProgress(s: LevelStats): LevelProgress {
  const points = levelPoints(s);
  const level = levelInfo(levelFor(points, s.ratingAverage, s.ratingCount));
  const next = level.level < 5 ? LEVELS[level.level] : undefined;
  if (!next) return { points, level, fraction: 1, tips: ['Du har högsta nivån. Fortsätt så för att behålla den.'] };

  const tips: string[] = [];
  const missing = next.minPoints - points;
  if (missing > 0) {
    const visits = Math.ceil(missing / POINTS.completed);
    tips.push(`${missing} poäng kvar, till exempel ${visits} genomförda ${visits === 1 ? 'bokning' : 'bokningar'} i appen.`);
  }
  if (next.minReviews !== undefined && s.ratingCount < next.minReviews) {
    const n = next.minReviews - s.ratingCount;
    tips.push(`${n} ${n === 1 ? 'recension' : 'recensioner'} till.`);
  }
  if (next.minRating !== undefined && s.ratingAverage < next.minRating) {
    tips.push(`Snittbetyg på minst ${next.minRating.toString().replace('.', ',')}.`);
  }
  tips.push('Stamkunder som kommer tillbaka ger extra poäng.');
  const span = next.minPoints - level.minPoints;
  return { points, level, next, fraction: Math.min(1, Math.max(0, (points - level.minPoints) / span)), tips };
}
