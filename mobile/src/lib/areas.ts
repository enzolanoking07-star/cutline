import type { GeoPoint } from '@/types/models';

/**
 * Launch areas (Stockholm). Used by barber onboarding until address geocoding
 * and device location arrive in Phase 7. Coordinates are area centres.
 */
export interface Area {
  name: string;
  city: string;
  location: GeoPoint;
}

export const AREAS: Area[] = [
  { name: 'Norrmalm', city: 'Stockholm', location: { latitude: 59.3347, longitude: 18.0632 } },
  { name: 'Södermalm', city: 'Stockholm', location: { latitude: 59.3155, longitude: 18.0714 } },
  { name: 'Vasastan', city: 'Stockholm', location: { latitude: 59.3446, longitude: 18.0456 } },
  { name: 'Östermalm', city: 'Stockholm', location: { latitude: 59.3383, longitude: 18.0838 } },
  { name: 'Kungsholmen', city: 'Stockholm', location: { latitude: 59.3326, longitude: 18.0306 } },
  { name: 'Gamla stan', city: 'Stockholm', location: { latitude: 59.3251, longitude: 18.0711 } },
  { name: 'Hammarby sjöstad', city: 'Stockholm', location: { latitude: 59.3042, longitude: 18.1024 } },
  { name: 'Solna', city: 'Solna', location: { latitude: 59.3600, longitude: 18.0009 } },
  { name: 'Sundbyberg', city: 'Sundbyberg', location: { latitude: 59.3613, longitude: 17.9719 } },
  { name: 'Nacka', city: 'Nacka', location: { latitude: 59.3105, longitude: 18.1637 } },
];

/** Used until the user shares their location or picks an area. */
export const DEFAULT_PLACE = { label: 'Stockholm Central', location: { latitude: 59.3303, longitude: 18.0586 } };
