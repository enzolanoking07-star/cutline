import type { GeoPoint } from '@/types/models';
import { AREAS, Area } from './areas';
import { distanceKm } from './geo';

/**
 * Text matching used by demo mode. Mirrors search_matches() in
 * supabase/migrations/*_search.sql: case- and accent-insensitive, every word
 * must occur; words of 4+ letters may have one extra or missing letter.
 */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Levenshtein distance ≤ 1 (one inserted, deleted or substituted letter). */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export function searchMatches(text: string, query: string): boolean {
  const haystack = normalizeSearch(text);
  const words = haystack.split(/[^a-z0-9]+/).filter(Boolean);
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  return terms.every(
    (t) => haystack.includes(t) || (t.length >= 4 && words.some((w) => withinOneEdit(t, w) && w[0] === t[0])),
  );
}

/** The launch area closest to a point, with its distance. */
export function nearestArea(point: GeoPoint): { area: Area; km: number } {
  let best = { area: AREAS[0], km: Infinity };
  for (const area of AREAS) {
    const km = distanceKm(point, area.location);
    if (km < best.km) best = { area, km };
  }
  return best;
}

/**
 * Rounds coordinates to ~100 m before they are sent anywhere: enough for
 * "distance to barber", without sharing the user's exact position.
 */
export function coarsen(p: GeoPoint): GeoPoint {
  return { latitude: Math.round(p.latitude * 1000) / 1000, longitude: Math.round(p.longitude * 1000) / 1000 };
}
