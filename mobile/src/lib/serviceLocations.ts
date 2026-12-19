import type { BookingStatus, ServiceLocation } from '@/types/models';

export const SERVICE_LOCATIONS: { key: ServiceLocation; label: string; hint: string }[] = [
  { key: 'salon', label: 'Hos frisören', hint: 'Kunden kommer till dig' },
  { key: 'customer_home', label: 'Hemma hos dig', hint: 'Du åker hem till kunden' },
  { key: 'agreed', label: 'Plats bestäms ihop', hint: 'Ni bestämmer i chatten' },
];

/** Label as the customer reads it ("Hemma hos dig"). */
export const locationLabel = (key: ServiceLocation | undefined): string =>
  SERVICE_LOCATIONS.find((l) => l.key === (key ?? 'salon'))!.label;

/** Label as the barber reads it about a booking. */
export const locationLabelForBarber = (key: ServiceLocation | undefined): string =>
  key === 'customer_home' ? 'Hemma hos kunden' : key === 'agreed' ? 'Plats bestäms ihop' : 'Hos dig';

/** Barbers saved before the setting existed cut at their own place. */
export const serviceLocationsOf = (b: { serviceLocations?: ServiceLocation[] }): ServiceLocation[] =>
  b.serviceLocations?.length ? b.serviceLocations : ['salon'];

/** Toggle one place, never leaving the list empty; keeps a stable order. */
export function toggleServiceLocation(list: ServiceLocation[], key: ServiceLocation): ServiceLocation[] {
  const next = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
  return next.length ? SERVICE_LOCATIONS.map((l) => l.key).filter((k) => next.includes(k)) : list;
}

export const HOME_ADDRESS_MIN = 5;
export const HOME_ADDRESS_MAX = 120;

/** Error text for a customer's home address, or null when it is fine. */
export function homeAddressError(address: string): string | null {
  const a = address.trim();
  if (a.length < HOME_ADDRESS_MIN) return 'Skriv din adress, till exempel Ringvägen 1.';
  if (a.length > HOME_ADDRESS_MAX) return `Högst ${HOME_ADDRESS_MAX} tecken.`;
  return null;
}

/**
 * Whether the exact address of a booking may be shown (mirrors get_booking_place):
 * the barber's address reaches the customer only once confirmed; the customer's
 * home address reaches the barber while the request is open or confirmed.
 */
export function canSeeAddress(type: ServiceLocation, status: BookingStatus, viewer: 'customer' | 'barber'): boolean {
  if (type === 'agreed') return false;
  if (type === 'salon') return viewer === 'barber' || status === 'confirmed';
  return viewer === 'customer' || status === 'pending' || status === 'confirmed';
}
