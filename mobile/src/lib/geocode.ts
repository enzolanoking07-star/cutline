import { Platform } from 'react-native';
import type { GeoPoint } from '@/types/models';
import { findCity, inSweden } from './places';

/**
 * Finds the map position of a shop address with OpenStreetMap's public geocoder
 * (Nominatim). Only the shop's own street address and city are sent; this runs
 * when a barber saves the profile, never for customers.
 */
export async function geocodeAddress(address: string, city: string): Promise<GeoPoint | null> {
  const params = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'se', city: city.trim() });
  if (address.trim()) params.set('street', address.trim());
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { Accept: 'application/json', 'Accept-Language': 'sv', ...(Platform.OS !== 'web' && { 'User-Agent': 'Cutline-app/1.0' }) },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { lat?: string; lon?: string }[];
    const p = rows[0] && { latitude: Number(rows[0].lat), longitude: Number(rows[0].lon) };
    if (!p || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) || !inSweden(p)) return null;
    return { latitude: Math.round(p.latitude * 1e5) / 1e5, longitude: Math.round(p.longitude * 1e5) / 1e5 };
  } catch {
    return null;
  }
}

/** The address's position, or else the city's centre (from the list, or looked up), or null. */
export async function locateShop(address: string, city: string): Promise<{ location: GeoPoint; exact: boolean } | null> {
  const exact = await geocodeAddress(address, city);
  if (exact) return { location: exact, exact: true };
  const known = findCity(city);
  if (known) return { location: known.location, exact: false };
  const town = await geocodeAddress('', city);
  return town ? { location: town, exact: false } : null;
}
