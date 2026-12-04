import { barbers as seedBarbers, initialBookings, reviews as seedReviews } from '@/data/mockData';
import { DEFAULT_PLACE } from '@/lib/areas';
import { searchMatches } from '@/lib/search';
import { findNextAvailable, getSlotsForDay, overlaps, BLOCKING_STATUSES, MIN_LEAD_TIME_MINUTES } from '@/lib/availability';
import { canCancel } from '@/lib/bookingRules';
import { distanceKm } from '@/lib/geo';
import { bayesianRating, isNewBarber, relevanceScore } from '@/lib/ranking';
import { PORTFOLIO_LIMIT, MEDIA_RULES } from '@/lib/mediaRules';
import type { Barber, BarberListItem, Booking, GeoPoint, LocalImage } from '@/types/models';
import { DataSource, DataSourceError } from './dataSource';
import { mockProfiles, mockSession } from './mock/session';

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

const isPublic = (b: Barber) => (b.status ?? 'active') === 'active';
const myBarber = () => {
  const me = mockSession.userId;
  return me ? barbers.find((b) => b.profileId === me) : undefined;
};

/** Mirrors RLS: only the owner may manage a barber profile or see its bookings. */
function requireOwnBarber(barberId: string): Barber {
  mockSession.requireUser();
  const b = myBarber();
  if (!b || b.id !== barberId) throw new DataSourceError('forbidden', 'You are not allowed to do that.');
  return b;
}

function withBarber(bk: Booking): Booking {
  const b = barbers.find((x) => x.id === bk.barberId);
  return b && isPublic(b) ? { ...bk, barberName: b.displayName, barberAvatarUrl: b.avatarUrl } : bk;
}

/** Demo mode keeps photos as data URIs in memory (nothing leaves the device). */
function demoImageUrl(image: LocalImage, kind: keyof typeof MEDIA_RULES): string {
  if (image.mimeType !== 'image/jpeg' || image.sizeBytes > MEDIA_RULES[kind].maxBytes) {
    throw new DataSourceError('invalid_input', 'This photo is too large. Please choose a smaller one.');
  }
  return `data:image/jpeg;base64,${image.base64}`;
}

function toListItem(b: Barber, near: GeoPoint): BarberListItem {
  const active = b.services.filter((s) => s.isActive);
  const shortest = Math.min(...active.map((s) => s.durationMinutes));
  return {
    ...b,
    distanceKm: distanceKm(near, b.location),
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
    const q = f.query?.trim() ?? '';
    if (q.length > 100) throw new DataSourceError('invalid_input', 'Please check your input.');
    const near = f.near ?? DEFAULT_PLACE.location;
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    let list = barbers.filter((b) => isPublic(b) && b.services.some((s) => s.isActive)).map((b) => toListItem(b, near));
    if (q) {
      list = list.filter((b) =>
        searchMatches([b.displayName, b.area, b.city, b.address, ...b.specialties, ...b.services.filter((s) => s.isActive).map((s) => s.name)].join(' '), q),
      );
    }
    if (f.maxPriceMinor != null) list = list.filter((b) => b.fromPriceMinor <= f.maxPriceMinor!);
    // Barbers without reviews are not excluded by a rating filter: we use the fair (Bayesian) score.
    if (f.minRating != null) list = list.filter((b) => bayesianRating(b.ratingAverage, b.ratingCount) >= f.minRating!);
    if (f.maxDistanceKm != null) list = list.filter((b) => b.distanceKm <= f.maxDistanceKm!);
    if (f.availableToday) list = list.filter((b) => b.nextAvailable && new Date(b.nextAvailable) <= endOfToday);

    const byId = (a: BarberListItem, b: BarberListItem) => a.id.localeCompare(b.id);
    switch (f.sort ?? 'recommended') {
      case 'distance':
        list.sort((a, b) => a.distanceKm - b.distanceKm || byId(a, b));
        break;
      case 'price_low':
        list.sort((a, b) => a.fromPriceMinor - b.fromPriceMinor || relevanceScore(b) - relevanceScore(a) || byId(a, b));
        break;
      case 'rating':
        list.sort((a, b) => bayesianRating(b.ratingAverage, b.ratingCount) - bayesianRating(a.ratingAverage, a.ratingCount) || byId(a, b));
        break;
      default:
        list.sort((a, b) => relevanceScore(b) - relevanceScore(a) || byId(a, b));
    }
    const limit = Math.min(Math.max(f.limit ?? 20, 1), 50);
    const offset = Math.min(Math.max(f.offset ?? 0, 0), 1000);
    return { items: list.slice(offset, offset + limit), total: list.length };
  },

  async getBarber(id) {
    await delay(120);
    const b = barbers.find((x) => x.id === id);
    if (!b || (!isPublic(b) && myBarber()?.id !== id)) return undefined;
    if (isPublic(b)) b.profileViews += 1;
    return clone(b);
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

  async getMyContext() {
    const id = mockSession.userId;
    const p = id ? mockProfiles.get(id) : undefined;
    if (!p) return null;
    const b = myBarber();
    return { userId: p.id, role: p.role, fullName: p.fullName, barberId: b?.id, barberStatus: b ? (b.status ?? 'active') : undefined };
  },

  async getMyProfile() {
    await delay(80);
    return clone(mockSession.requireUser());
  },

  async updateMyProfile(patch) {
    await delay(200);
    const me = mockSession.requireUser();
    Object.assign(me, {
      ...(patch.fullName !== undefined && { fullName: patch.fullName }),
      ...(patch.phone !== undefined && { phone: patch.phone || undefined }),
      ...(patch.city !== undefined && { city: patch.city || undefined }),
    });
    return clone(me);
  },

  async createBarberProfile(input) {
    await delay(300);
    const me = mockSession.requireUser();
    if (me.role !== 'barber') throw new DataSourceError('forbidden', 'You are not allowed to do that.');
    if (myBarber()) throw new DataSourceError('invalid_input', 'This already exists.');
    const b: Barber = {
      id: `b-new-${++seq}`,
      profileId: me.id,
      status: 'pending_review',
      displayName: input.displayName,
      avatarUrl: '',
      coverUrl: '',
      bio: input.bio ?? '',
      yearsExperience: input.yearsExperience ?? 0,
      specialties: [],
      address: input.address,
      area: input.area,
      city: input.city,
      location: input.location,
      ratingAverage: 0,
      ratingCount: 0,
      profileViews: 0,
      isVerified: false,
      createdAt: new Date().toISOString(),
      services: [],
      portfolio: [],
      workingHours: [],
    };
    barbers = [...barbers, b];
    return clone(b);
  },

  async getMyBookings() {
    await delay(120);
    const me = mockSession.requireUser();
    return clone(bookings.filter((b) => b.customerId === me.id).map(withBarber));
  },

  async createBooking({ barberId, serviceId, startsAt, note }) {
    await delay(350);
    const me = mockSession.requireUser();
    if (me.role !== 'customer') throw new DataSourceError('forbidden', 'Only customer accounts can book.');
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
      customerId: me.id,
      customerName: me.fullName,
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
    return clone(withBarber(booking));
  },

  async cancelBooking(id, by) {
    await delay(250);
    const b = bookings.find((x) => x.id === id);
    if (!b) throw new DataSourceError('not_found', 'Booking not found');
    const me = mockSession.requireUser();
    if (by === 'customer' ? b.customerId !== me.id : myBarber()?.id !== b.barberId) {
      throw new DataSourceError('forbidden', 'You are not allowed to do that.');
    }
    const check = canCancel(b, by);
    if (!check.allowed) throw new DataSourceError('forbidden', check.reason ?? 'Cannot cancel');
    return updateBooking(id, { status: by === 'customer' ? 'cancelled_by_customer' : 'cancelled_by_barber' });
  },

  async getBarberBookings(barberId) {
    await delay(120);
    requireOwnBarber(barberId);
    return clone(byBarber(barberId));
  },

  async respondToBooking(id, accept) {
    await delay(250);
    const b = bookings.find((x) => x.id === id);
    if (b) requireOwnBarber(b.barberId);
    if (!b || b.status !== 'pending') throw new DataSourceError('forbidden', 'Only pending requests can be answered.');
    return updateBooking(id, { status: accept ? 'confirmed' : 'rejected' });
  },

  async updateBarberProfile(barberId, patch) {
    await delay(250);
    const b = requireOwnBarber(barberId);
    Object.assign(b, clone(patch));
    return clone(b);
  },

  async upsertService(barberId, service) {
    await delay(200);
    const b = requireOwnBarber(barberId);
    const full = { ...service, barberId, id: service.id || `s-new-${++seq}` };
    const i = b.services.findIndex((s) => s.id === full.id);
    if (i >= 0) b.services[i] = full;
    else b.services.push(full);
    return clone(full);
  },

  async removeService(barberId, serviceId) {
    await delay(150);
    const b = requireOwnBarber(barberId);
    // Soft-delete keeps historical bookings referencing the service intact.
    b.services = b.services.map((s) => (s.id === serviceId ? { ...s, isActive: false } : s));
  },

  async setWorkingHours(barberId, hours) {
    await delay(150);
    requireOwnBarber(barberId).workingHours = clone(hours);
  },

  async setMyAvatar(image) {
    await delay(400);
    const me = mockSession.requireUser();
    me.avatarUrl = image ? demoImageUrl(image, 'avatar') : undefined;
    return clone(me);
  },

  async setBarberImage(barberId, kind, image) {
    await delay(400);
    const b = requireOwnBarber(barberId);
    const url = image ? demoImageUrl(image, kind) : '';
    if (kind === 'avatar') b.avatarUrl = url;
    else b.coverUrl = url;
    return clone(b);
  },

  async addPortfolioPhoto(barberId, image, caption) {
    await delay(500);
    const b = requireOwnBarber(barberId);
    if (b.portfolio.length >= PORTFOLIO_LIMIT) {
      throw new DataSourceError('invalid_input', `Your portfolio is full (${PORTFOLIO_LIMIT} photos). Remove one to add another.`);
    }
    const item = { id: `pf-${++seq}`, barberId, imageUrl: demoImageUrl(image, 'portfolio'), caption: caption?.trim() || undefined };
    b.portfolio = [...b.portfolio, item];
    return clone(item);
  },

  async removePortfolioPhoto(barberId, itemId) {
    await delay(250);
    const b = requireOwnBarber(barberId);
    if (!b.portfolio.some((p) => p.id === itemId)) throw new DataSourceError('forbidden', 'You are not allowed to do that.');
    b.portfolio = b.portfolio.filter((p) => p.id !== itemId);
  },
};

/** Test helper: reset in-memory state. */
export function __resetMockData() {
  barbers = clone(seedBarbers);
  bookings = clone(initialBookings);
  mockSession.set(null);
}
