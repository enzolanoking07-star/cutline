import { barbers as seedBarbers, demoCustomer, DEMO_USER_LOCATION, initialBookings, reviews as seedReviews } from '@/data/mockData';
import { findNextAvailable, getSlotsForDay, overlaps, BLOCKING_STATUSES, MIN_LEAD_TIME_MINUTES } from '@/lib/availability';
import { canCancel } from '@/lib/bookingRules';
import { distanceKm } from '@/lib/geo';
import { bayesianRating, isNewBarber, relevanceScore } from '@/lib/ranking';
import type { Barber, BarberListItem, Booking } from '@/types/models';
import { DataSource, DataSourceError } from './dataSource';

/**
 * In-memory implementation used until Supabase is connected.
 * It deliberately performs the same validation the server will (slot conflicts,
 * lead time, status transitions) so UI flows are exercised realistically.
 */

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const delay = (ms = 180) => new Promise((r) => setTimeout(r, ms));

let barbers: Barber[] = clone(seedBarbers);
let bookings: Booking[] = clone(initialBookings);
const reviews = clone(seedReviews);
let seq = 1000;

const byBarber = (id: string) => bookings.filter((b) => b.barberId === id);

function findBarber(id: string): Barber {
  const b = barbers.find((x) => x.id === id);
  if (!b) throw new DataSourceError('not_found', 'Barber not found');
  return b;
}

function toListItem(b: Barber): BarberListItem {
  const active = b.services.filter((s) => s.isActive);
  const shortest = Math.min(...active.map((s) => s.durationMinutes));
  return {
    ...b,
    distanceKm: distanceKm(DEMO_USER_LOCATION, b.location),
    fromPriceMinor: Math.min(...active.map((s) => s.priceMinor)),
    nextAvailable: findNextAvailable({ durationMinutes: shortest, workingHours: b.workingHours, bookings: byBarber(b.id) }),
    isNew: isNewBarber(b.createdAt),
  };
}

function updateBooking(id: string, patch: Partial<Booking>): Booking {
  const i = bookings.findIndex((b) => b.id === id);
  if (i < 0) throw new DataSourceError('not_found', 'Booking not found');
  bookings[i] = { ...bookings[i], ...patch };
  return clone(bookings[i]);
}

export const mockDataSource: DataSource = {
  async searchBarbers(f) {
    await delay();
    const q = f.query?.trim().toLowerCase();
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    let list = barbers.filter((b) => b.services.some((s) => s.isActive)).map(toListItem);
    if (q) {
      list = list.filter((b) =>
        [b.displayName, b.area, b.city, b.address, ...b.specialties, ...b.services.map((s) => s.name)]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    if (f.maxPriceMinor != null) list = list.filter((b) => b.fromPriceMinor <= f.maxPriceMinor!);
    // Barbers without reviews are not excluded by a rating filter: we use the fair (Bayesian) score.
    if (f.minRating != null) list = list.filter((b) => bayesianRating(b.ratingAverage, b.ratingCount) >= f.minRating!);
    if (f.maxDistanceKm != null) list = list.filter((b) => b.distanceKm <= f.maxDistanceKm!);
    if (f.availableToday) list = list.filter((b) => b.nextAvailable && new Date(b.nextAvailable) <= endOfToday);

    switch (f.sort ?? 'recommended') {
      case 'distance':
        return list.sort((a, b) => a.distanceKm - b.distanceKm);
      case 'price_low':
        return list.sort((a, b) => a.fromPriceMinor - b.fromPriceMinor);
      case 'rating':
        return list.sort((a, b) => bayesianRating(b.ratingAverage, b.ratingCount) - bayesianRating(a.ratingAverage, a.ratingCount));
      default:
        return list.sort((a, b) => relevanceScore(b) - relevanceScore(a));
    }
  },

  async getBarber(id) {
    await delay(120);
    const b = barbers.find((x) => x.id === id);
    if (b) b.profileViews += 1;
    return b ? clone(b) : undefined;
  },

  async getReviews(barberId) {
    await delay(100);
    return reviews.filter((r) => r.barberId === barberId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getSlots(barberId, serviceId, date) {
    await delay(120);
    const b = findBarber(barberId);
    const s = b.services.find((x) => x.id === serviceId);
    if (!s) throw new DataSourceError('not_found', 'Service not found');
    return getSlotsForDay({ date, durationMinutes: s.durationMinutes, workingHours: b.workingHours, bookings: byBarber(barberId) });
  },

  async getCurrentCustomer() {
    return clone(demoCustomer);
  },

  async getCustomerBookings(customerId) {
    await delay(120);
    return clone(bookings.filter((b) => b.customerId === customerId));
  },

  async createBooking({ barberId, serviceId, startsAt, customerId, note }) {
    await delay(350);
    const b = findBarber(barberId);
    const s = b.services.find((x) => x.id === serviceId && x.isActive);
    if (!s) throw new DataSourceError('invalid_input', 'This service is no longer offered.');
    const start = new Date(startsAt).getTime();
    const end = start + s.durationMinutes * 60_000;
    if (start < Date.now() + MIN_LEAD_TIME_MINUTES * 60_000) {
      throw new DataSourceError('slot_unavailable', 'This time is too soon to book.');
    }
    const clash = byBarber(barberId).some(
      (x) => BLOCKING_STATUSES.includes(x.status) && overlaps(start, end, new Date(x.startsAt).getTime(), new Date(x.endsAt).getTime()),
    );
    if (clash) throw new DataSourceError('slot_unavailable', 'Sorry, this time was just taken. Please pick another.');

    const booking: Booking = {
      id: `bk-${++seq}`,
      barberId,
      customerId,
      customerName: demoCustomer.fullName,
      serviceId: s.id,
      serviceName: s.name,
      priceMinor: s.priceMinor,
      durationMinutes: s.durationMinutes,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
      status: 'pending',
      note,
      createdAt: new Date().toISOString(),
    };
    bookings = [...bookings, booking];
    return clone(booking);
  },

  async cancelBooking(id, by) {
    await delay(250);
    const b = bookings.find((x) => x.id === id);
    if (!b) throw new DataSourceError('not_found', 'Booking not found');
    const check = canCancel(b, by);
    if (!check.allowed) throw new DataSourceError('forbidden', check.reason ?? 'Cannot cancel');
    return updateBooking(id, { status: by === 'customer' ? 'cancelled_by_customer' : 'cancelled_by_barber' });
  },

  async getBarberBookings(barberId) {
    await delay(120);
    return clone(byBarber(barberId));
  },

  async respondToBooking(id, accept) {
    await delay(250);
    const b = bookings.find((x) => x.id === id);
    if (!b || b.status !== 'pending') throw new DataSourceError('forbidden', 'Only pending requests can be answered.');
    return updateBooking(id, { status: accept ? 'confirmed' : 'rejected' });
  },

  async updateBarberProfile(barberId, patch) {
    await delay(250);
    const b = findBarber(barberId);
    Object.assign(b, patch);
    return clone(b);
  },

  async upsertService(barberId, service) {
    await delay(200);
    const b = findBarber(barberId);
    const full = { ...service, barberId, id: service.id || `s-new-${++seq}` };
    const i = b.services.findIndex((s) => s.id === full.id);
    if (i >= 0) b.services[i] = full;
    else b.services.push(full);
    return clone(full);
  },

  async removeService(barberId, serviceId) {
    await delay(150);
    const b = findBarber(barberId);
    // Soft-delete keeps historical bookings referencing the service intact.
    b.services = b.services.map((s) => (s.id === serviceId ? { ...s, isActive: false } : s));
  },

  async setWorkingHours(barberId, hours) {
    await delay(150);
    findBarber(barberId).workingHours = clone(hours);
  },
};

/** Test helper: reset in-memory state. */
export function __resetMockData() {
  barbers = clone(seedBarbers);
  bookings = clone(initialBookings);
}
