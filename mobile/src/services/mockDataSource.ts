import { barbers as seedBarbers, initialBookings, reviews as seedReviews } from '@/data/mockData';
import { DEFAULT_PLACE } from '@/lib/areas';
import { searchMatches } from '@/lib/search';
import { clienteleOf } from '@/lib/clientele';
import { canSeeAddress, homeAddressError, serviceLocationsOf } from '@/lib/serviceLocations';
import { findNextAvailable, getSlotsForDay, overlaps, BLOCKING_STATUSES, MIN_LEAD_TIME_MINUTES } from '@/lib/availability';
import { canCancel } from '@/lib/bookingRules';
import { distanceKm } from '@/lib/geo';
import { bayesianRating, isNewBarber, relevanceScore } from '@/lib/ranking';
import { levelFor, levelPoints, type LevelStats } from '@/lib/levels';
import { PORTFOLIO_LIMIT, MEDIA_RULES } from '@/lib/mediaRules';
import type { AppNotification, Barber, ChatMessage, ChatStatus, Conversation, CutOffer, CutRequest, Review, BarberListItem, Booking, GeoPoint, LocalImage, NotificationType, OpenCutRequest } from '@/types/models';
import { cutRequestError, isRequestOpen, todayKey } from '@/lib/cutRequests';
import { messagePreview, notificationCopy, notificationTypesFor, shortName } from '@/lib/notifications';
import { CHAT_MESSAGE_MAX, CHAT_REQUEST_MAX } from '@/lib/chat';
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
let reviews: Review[] = clone(seedReviews);
const reports: { reporterId: string; targetType: string; targetId: string; createdAt: number }[] = [];
let seq = 1000;
/** Customers' home addresses per booking (private, like public.booking_addresses). */
const homeAddresses = new Map<string, string>();

const byBarber = (id: string) => bookings.filter((b) => b.barberId === id);

function findBarber(id: string): Barber {
  const b = barbers.find((x) => x.id === id);
  if (!b) throw new DataSourceError('not_found', 'Frisören hittades inte');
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
  if (!b || b.id !== barberId) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
  return b;
}

function withBarber(bk: Booking): Booking {
  const b = barbers.find((x) => x.id === bk.barberId);
  const rv = reviews.find((r) => r.bookingId === bk.id);
  const withReview = rv ? { ...bk, review: { id: rv.id, rating: rv.rating } } : bk;
  return b && isPublic(b) ? { ...withReview, barberName: b.displayName, barberAvatarUrl: b.avatarUrl } : withReview;
}

/** Demo mode keeps photos as data URIs in memory (nothing leaves the device). */
function demoImageUrl(image: LocalImage, kind: keyof typeof MEDIA_RULES): string {
  if (image.mimeType !== 'image/jpeg' || image.sizeBytes > MEDIA_RULES[kind].maxBytes) {
    throw new DataSourceError('invalid_input', 'Bilden är för stor. Välj en mindre.');
  }
  return `data:image/jpeg;base64,${image.base64}`;
}

/**
 * Demo stand-in for the server's barber_level_stats: the seed's review count stands for past
 * visits (the demo has no years of booking history), plus what happens during the session.
 */
export function mockLevelStats(b: Barber, allBookings: Booking[], allReviews: Review[]): LevelStats {
  const mine = allBookings.filter((x) => x.barberId === b.id);
  const done = mine.filter((x) => x.status === 'completed');
  const visits = new Map<string, number>();
  for (const x of done) visits.set(x.customerId, (visits.get(x.customerId) ?? 0) + 1);
  const sessionReviews = allReviews.filter((r) => r.barberId === b.id && done.some((x) => x.id === r.bookingId));
  const historic = Math.max(0, b.ratingCount - sessionReviews.length);
  const fiveShare = Math.min(1, Math.max(0, b.ratingAverage - 4));
  return {
    completed: historic + done.length,
    repeatCustomers: Math.floor(historic / 5) + [...visits.values()].filter((n) => n >= 2).length,
    fiveStar: Math.round(historic * fiveShare) + sessionReviews.filter((r) => r.rating === 5).length,
    fourStar: historic - Math.round(historic * fiveShare) + sessionReviews.filter((r) => r.rating === 4).length,
    lowStar: sessionReviews.filter((r) => r.rating <= 2).length,
    barberCancellations: mine.filter((x) => x.status === 'cancelled_by_barber').length,
    upheldReports: 0,
    ratingAverage: b.ratingAverage,
    ratingCount: b.ratingCount,
  };
}

function withLevel<T extends Barber>(b: T): T {
  const s = mockLevelStats(b, bookings, reviews);
  return { ...b, level: levelFor(levelPoints(s), s.ratingAverage, s.ratingCount) };
}

function toListItem(b: Barber, near: GeoPoint): BarberListItem {
  const active = b.services.filter((s) => s.isActive);
  const shortest = Math.min(...active.map((s) => s.durationMinutes));
  return {
    ...withLevel(b),
    distanceKm: distanceKm(near, b.location),
    fromPriceMinor: Math.min(...active.map((s) => s.priceMinor)),
    nextAvailable: findNextAvailable({ durationMinutes: shortest, workingHours: b.workingHours, bookings: byBarber(b.id) }),
    isNew: isNewBarber(b.createdAt),
  };
}

/** In-memory notifications, mirroring the database triggers in migration 008. */
let notifications: (AppNotification & { userId: string })[] = [];
const pushTokens = new Map<string, string>();

function notifyUser(userId: string, type: NotificationType, bk?: Booking, barberId?: string) {
  const barber = barberId ? barbers.find((x) => x.id === barberId) : bk ? barbers.find((x) => x.id === bk.barberId) : undefined;
  const { title, body } = notificationCopy(type, { booking: bk, barberName: barber?.displayName, customerName: bk?.customerName });
  notifications = [
    { id: `nt-${++seq}`, userId, type, title, body, bookingId: bk?.id, barberId: barber?.id, createdAt: new Date().toISOString() },
    ...notifications,
  ];
}

/** In-memory cut requests, mirroring migration 022. */
interface MockCutRequest extends Omit<CutRequest, 'offers' | 'status'> {
  customerId: string;
  status: 'open' | 'booked' | 'cancelled' | 'removed';
}
interface MockCutOffer {
  id: string;
  requestId: string;
  barberId: string;
  serviceId: string;
  priceMinor: number;
  startsAt: string;
  message?: string;
  status: 'sent' | 'accepted' | 'declined' | 'withdrawn';
  createdAt: string;
}
let cutRequests: MockCutRequest[] = [];
let cutOffers: MockCutOffer[] = [];

/** In-memory chats, mirroring migration 016. */
interface MockConversation {
  id: string;
  customerId: string;
  barberId: string;
  status: ChatStatus;
  createdAt: string;
  lastMessageAt?: string;
}
let conversations: MockConversation[] = [];
let messages: (Omit<ChatMessage, 'mine'>)[] = [];

function notifyChat(userId: string, type: NotificationType, c: MockConversation, message = '') {
  const barber = barbers.find((x) => x.id === c.barberId);
  const customer = mockProfiles.get(c.customerId);
  const fromCustomer = type === 'chat_request' || (type === 'chat_message' && userId === barber?.profileId);
  const { title, body } = notificationCopy(type, {
    barberName: barber?.displayName,
    customerName: fromCustomer ? customer?.fullName || 'En kund' : undefined,
    message,
  });
  notifications = [
    { id: `nt-${++seq}`, userId, type, title, body, barberId: c.barberId, conversationId: c.id, createdAt: new Date().toISOString() },
    ...notifications,
  ];
}

function chatView(c: MockConversation, me: string): Conversation {
  const barber = barbers.find((x) => x.id === c.barberId);
  const customer = mockProfiles.get(c.customerId);
  const mine = messages.filter((m) => m.conversationId === c.id);
  const last = mine[mine.length - 1];
  const isCustomer = c.customerId === me;
  return {
    id: c.id,
    barberId: c.barberId,
    customerId: c.customerId,
    status: c.status,
    mySide: isCustomer ? 'customer' : 'barber',
    otherName: isCustomer ? barber?.displayName ?? '' : shortName(customer?.fullName || 'Kund'),
    otherAvatarUrl: isCustomer ? barber?.avatarUrl ?? '' : customer?.avatarUrl ?? '',
    lastMessage: last?.body,
    lastMessageAt: c.lastMessageAt ?? c.createdAt,
    lastSenderIsMe: last?.senderId === me,
    unreadCount: mine.filter((m) => !m.readAt && m.senderId !== me).length,
    createdAt: c.createdAt,
  };
}

/** Mirrors RLS: only the customer and the barber of a chat can see it. */
function myConversation(id: string): MockConversation {
  const me = mockSession.requireUser();
  const c = conversations.find((x) => x.id === id);
  const barber = c && barbers.find((x) => x.id === c.barberId);
  if (!c || (c.customerId !== me.id && barber?.profileId !== me.id)) throw new DataSourceError('not_found', 'Chatten hittades inte.');
  return c;
}

function addMessage(c: MockConversation, senderId: string, body: string): Omit<ChatMessage, 'mine'> {
  const m = { id: `msg-${++seq}`, conversationId: c.id, senderId, body, createdAt: new Date(Date.now() + seq).toISOString() };
  messages.push(m);
  c.lastMessageAt = m.createdAt;
  return m;
}

function onBookingChange(bk: Booking) {
  const barber = barbers.find((x) => x.id === bk.barberId);
  const barberUser = barber?.profileId;
  switch (bk.status) {
    case 'pending':
      if (barberUser) notifyUser(barberUser, 'booking_requested', bk);
      break;
    case 'confirmed':
      notifyUser(bk.customerId, 'booking_confirmed', bk);
      break;
    case 'rejected':
      notifyUser(bk.customerId, 'booking_declined', bk);
      break;
    case 'cancelled_by_customer':
      if (barberUser) notifyUser(barberUser, 'booking_cancelled', bk);
      break;
    case 'cancelled_by_barber':
      notifyUser(bk.customerId, 'booking_cancelled', bk);
      break;
    case 'completed':
      notifyUser(bk.customerId, 'review_request', bk);
      break;
  }
}

function updateBooking(id: string, patch: Partial<Booking>): Booking {
  const i = bookings.findIndex((b) => b.id === id);
  if (i < 0) throw new DataSourceError('not_found', 'Bokningen hittades inte');
  bookings[i] = { ...bookings[i], ...patch };
  if (patch.status) onBookingChange(bookings[i]);
  return clone(bookings[i]);
}

export const mockDataSource: DataSource = {
  async searchBarbers(f) {
    await delay();
    const q = f.query?.trim() ?? '';
    if (q.length > 100) throw new DataSourceError('invalid_input', 'Kontrollera dina uppgifter.');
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
    if (f.clientele) list = list.filter((b) => clienteleOf(b).includes(f.clientele!));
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
    return clone(withLevel(b));
  },

  async getReviews(barberId) {
    await delay(100);
    return clone(reviews.filter((r) => r.barberId === barberId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  },

  async getSlots(barberId, serviceId, date) {
    await delay(120);
    const b = findBarber(barberId);
    const s = b.services.find((x) => x.id === serviceId);
    if (!s) throw new DataSourceError('not_found', 'Tjänsten hittades inte');
    return getSlotsForDay({ date, durationMinutes: s.durationMinutes, workingHours: b.workingHours, bookings: byBarber(barberId) });
  },

  async getMyContext() {
    const id = mockSession.userId;
    const p = id ? mockProfiles.get(id) : undefined;
    if (!p) return null;
    const b = myBarber();
    return { userId: p.id, role: p.role, fullName: p.fullName, barberId: b?.id, barberStatus: b ? (b.status ?? 'active') : undefined };
  },

  async switchMyRole(role) {
    await delay(200);
    const me = mockSession.requireUser();
    if (me.role === 'admin') throw new DataSourceError('forbidden', 'Kontotypen kan inte ändras för det här kontot.');
    if (me.role === role) return;
    const now = Date.now();
    const b = myBarber();
    const busy = bookings.some(
      (x) =>
        (me.role === 'customer' ? x.customerId === me.id : x.barberId === b?.id) &&
        (x.status === 'pending' || x.status === 'confirmed') &&
        new Date(x.endsAt).getTime() > now,
    );
    if (busy) throw new DataSourceError('forbidden', 'Du har kommande bokningar. Avboka eller vänta tills de är klara först.');
    if (b) {
      if (me.role === 'barber' && b.status !== 'suspended') Object.assign(b, { status: 'suspended', leftByOwner: true });
      else if (me.role === 'customer' && (b as { leftByOwner?: boolean }).leftByOwner) Object.assign(b, { status: 'pending_review', leftByOwner: false });
    }
    me.role = role;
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
      ...(patch.emailNotifications !== undefined && { emailNotifications: patch.emailNotifications }),
    });
    return clone(me);
  },

  async createBarberProfile(input) {
    await delay(300);
    const me = mockSession.requireUser();
    if (me.role !== 'barber') throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    if (myBarber()) throw new DataSourceError('invalid_input', 'Det finns redan.');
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

  async createBooking({ barberId, serviceId, startsAt, note, locationType = 'salon', customerAddress }) {
    await delay(350);
    const me = mockSession.requireUser();
    if (me.role !== 'customer') throw new DataSourceError('forbidden', 'Bara kundkonton kan boka.');
    const b = findBarber(barberId);
    const s = b.services.find((x) => x.id === serviceId && x.isActive);
    if (!s) throw new DataSourceError('invalid_input', 'Tjänsten erbjuds inte längre.');
    if (!serviceLocationsOf(b).includes(locationType)) {
      throw new DataSourceError('invalid_input', 'Frisören klipper inte på den platsen.');
    }
    if (locationType === 'customer_home' && homeAddressError(customerAddress ?? '')) {
      throw new DataSourceError('invalid_input', 'Skriv din adress så frisören hittar dit.');
    }
    const start = new Date(startsAt).getTime();
    const end = start + s.durationMinutes * 60_000;
    if (start < Date.now() + MIN_LEAD_TIME_MINUTES * 60_000) {
      throw new DataSourceError('slot_unavailable', 'Tiden ligger för nära i tid.');
    }
    const clash = byBarber(barberId).some(
      (x) => BLOCKING_STATUSES.includes(x.status) && overlaps(start, end, new Date(x.startsAt).getTime(), new Date(x.endsAt).getTime()),
    );
    if (clash) throw new DataSourceError('slot_unavailable', 'Tyvärr, tiden blev precis bokad. Välj en annan.');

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
      locationType,
      note,
      createdAt: new Date().toISOString(),
    };
    bookings = [...bookings, booking];
    if (locationType === 'customer_home') homeAddresses.set(booking.id, customerAddress!.trim());
    onBookingChange(booking);
    return clone(withBarber(booking));
  },

  async cancelBooking(id, by) {
    await delay(250);
    const b = bookings.find((x) => x.id === id);
    if (!b) throw new DataSourceError('not_found', 'Bokningen hittades inte');
    const me = mockSession.requireUser();
    if (by === 'customer' ? b.customerId !== me.id : myBarber()?.id !== b.barberId) {
      throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    }
    const check = canCancel(b, by);
    if (!check.allowed) throw new DataSourceError('forbidden', check.reason ?? 'Kan inte avboka');
    return updateBooking(id, { status: by === 'customer' ? 'cancelled_by_customer' : 'cancelled_by_barber' });
  },

  async getBookingPlace(id) {
    await delay(80);
    const b = bookings.find((x) => x.id === id);
    const me = mockSession.requireUser();
    const viewer = b?.customerId === me.id ? 'customer' : b && myBarber()?.id === b.barberId ? 'barber' : null;
    if (!b || !viewer) throw new DataSourceError('not_found', 'Bokningen hittades inte');
    const type = b.locationType ?? 'salon';
    let address: string | null = null;
    if (canSeeAddress(type, b.status, viewer)) {
      address = type === 'salon' ? findBarber(b.barberId).address || null : (homeAddresses.get(id) ?? null);
    }
    return { locationType: type, address };
  },

  async getBarberBookings(barberId) {
    await delay(120);
    requireOwnBarber(barberId);
    return clone(byBarber(barberId).map(withBarber));
  },

  async respondToBooking(id, accept) {
    await delay(250);
    const b = bookings.find((x) => x.id === id);
    if (b) requireOwnBarber(b.barberId);
    if (!b || b.status !== 'pending') throw new DataSourceError('forbidden', 'Bara obesvarade förfrågningar kan besvaras.');
    return updateBooking(id, { status: accept ? 'confirmed' : 'rejected' });
  },

  async updateBarberProfile(barberId, patch) {
    await delay(250);
    const b = requireOwnBarber(barberId);
    Object.assign(b, clone(patch));
    return clone(b);
  },

  async getMyBarberLocation() {
    await delay(80);
    const b = myBarber();
    return b ? { address: b.address, location: clone(b.location) } : null;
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
      throw new DataSourceError('invalid_input', `Din portfolio är full (${PORTFOLIO_LIMIT} bilder). Ta bort en för att lägga till en ny.`);
    }
    const item = { id: `pf-${++seq}`, barberId, imageUrl: demoImageUrl(image, 'portfolio'), caption: caption?.trim() || undefined };
    b.portfolio = [...b.portfolio, item];
    return clone(item);
  },

  async removePortfolioPhoto(barberId, itemId) {
    await delay(250);
    const b = requireOwnBarber(barberId);
    if (!b.portfolio.some((p) => p.id === itemId)) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    b.portfolio = b.portfolio.filter((p) => p.id !== itemId);
  },

  async submitReview(bookingId, rating, comment) {
    await delay(300);
    const me = mockSession.requireUser();
    const bk = bookings.find((x) => x.id === bookingId);
    if (!bk || bk.customerId !== me.id || bk.status !== 'completed') {
      throw new DataSourceError('forbidden', 'Du kan bara recensera dina egna genomförda bokningar.');
    }
    if (new Date(bk.endsAt).getTime() < Date.now() - 60 * 86_400_000) throw new DataSourceError('forbidden', 'Recensioner måste skrivas inom 60 dagar.');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new DataSourceError('invalid_input', 'Betyget måste vara mellan 1 och 5.');
    if (reviews.some((r) => r.bookingId === bookingId)) throw new DataSourceError('forbidden', 'Du har redan recenserat den här bokningen.');
    const review: Review = {
      id: `rv-${++seq}`,
      bookingId,
      barberId: bk.barberId,
      customerId: me.id,
      customerName: shortName(me.fullName),
      rating: rating as Review['rating'],
      comment: comment.trim().slice(0, 1000),
      createdAt: new Date().toISOString(),
    };
    reviews = [review, ...reviews];
    const b = findBarber(bk.barberId);
    b.ratingAverage = (b.ratingAverage * b.ratingCount + rating) / (b.ratingCount + 1);
    b.ratingCount += 1;
    notifyUser(b.profileId, 'review_received', bk);
    return clone(review);
  },

  async replyToReview(reviewId, reply) {
    await delay(250);
    const i = reviews.findIndex((r) => r.id === reviewId);
    if (i < 0) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    requireOwnBarber(reviews[i].barberId);
    const clean = reply.trim();
    if (clean.length > 500) throw new DataSourceError('invalid_input', 'Kontrollera dina uppgifter.');
    const first = !reviews[i].reply && !!clean;
    reviews[i] = { ...reviews[i], reply: clean || undefined, repliedAt: clean ? new Date().toISOString() : undefined };
    if (first) notifyUser(reviews[i].customerId, 'review_reply', undefined, reviews[i].barberId);
    return clone(reviews[i]);
  },

  async getConversations() {
    await delay(120);
    const me = mockSession.userId;
    if (!me) return [];
    const mine = myBarber();
    return conversations
      .filter((c) => c.customerId === me || c.barberId === mine?.id)
      .map((c) => chatView(c, me))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  },

  async getConversation(id) {
    await delay(80);
    const me = mockSession.requireUser();
    try {
      return chatView(myConversation(id), me.id);
    } catch {
      return undefined;
    }
  },

  async getMessages(conversationId) {
    await delay(80);
    const me = mockSession.requireUser();
    const c = myConversation(conversationId);
    return clone(messages.filter((m) => m.conversationId === c.id).slice(-200)).map((m) => ({ ...m, mine: m.senderId === me.id }));
  },

  async requestChat(barberId, message) {
    await delay(250);
    const me = mockSession.requireUser();
    const text = message.trim();
    if (!text) throw new DataSourceError('invalid_input', 'Kontrollera dina uppgifter.');
    if (text.length > CHAT_REQUEST_MAX) throw new DataSourceError('invalid_input', 'Meddelandet får vara högst 500 tecken.');
    const barber = barbers.find((x) => x.id === barberId);
    if (!barber || !isPublic(barber)) throw new DataSourceError('not_found', 'Frisören tar inte emot meddelanden just nu.');
    if (barber.profileId === me.id) throw new DataSourceError('forbidden', 'Du kan inte chatta med dig själv.');
    if (me.role !== 'customer') throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    const existing = conversations.find((c) => c.customerId === me.id && c.barberId === barberId);
    if (existing?.status === 'accepted') return chatView(existing, me.id);
    if (existing?.status === 'pending') throw new DataSourceError('forbidden', 'Du har redan skickat en förfrågan. Vänta på frisörens svar.');
    if (existing) throw new DataSourceError('forbidden', 'Frisören har tackat nej till att chatta. Du kan fortfarande boka en tid.');
    if (conversations.filter((c) => c.customerId === me.id && Date.parse(c.createdAt) > Date.now() - 86_400_000).length >= 10) {
      throw new DataSourceError('forbidden', 'Du har skickat många chattförfrågningar idag. Försök igen imorgon.');
    }
    const c: MockConversation = { id: `chat-${++seq}`, customerId: me.id, barberId, status: 'pending', createdAt: new Date().toISOString() };
    conversations.push(c);
    addMessage(c, me.id, text);
    notifyChat(barber.profileId, 'chat_request', c, text);
    return chatView(c, me.id);
  },

  async respondToChat(conversationId, accept) {
    await delay(200);
    const me = mockSession.requireUser();
    const c = myConversation(conversationId);
    if (c.barberId !== myBarber()?.id) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    const next: ChatStatus = accept ? 'accepted' : 'declined';
    if (c.status !== next) {
      const was = c.status;
      c.status = next;
      if (accept) notifyChat(c.customerId, 'chat_accepted', c);
      else if (was === 'pending') notifyChat(c.customerId, 'chat_declined', c);
    }
    return chatView(c, me.id);
  },

  async sendMessage(conversationId, body) {
    await delay(120);
    const me = mockSession.requireUser();
    const c = myConversation(conversationId);
    const text = body.trim();
    if (!text || text.length > CHAT_MESSAGE_MAX) throw new DataSourceError('invalid_input', 'Meddelandet får vara högst 2 000 tecken.');
    if (c.status !== 'accepted') throw new DataSourceError('forbidden', 'Chatten är stängd.');
    const m = addMessage(c, me.id, text);
    const barberUser = barbers.find((x) => x.id === c.barberId)?.profileId;
    const recipient = me.id === c.customerId ? barberUser : c.customerId;
    if (recipient && !notifications.some((n) => n.userId === recipient && n.conversationId === c.id && n.type === 'chat_message' && !n.readAt)) {
      notifyChat(recipient, 'chat_message', c, messagePreview(text));
    }
    return { ...clone(m), mine: true };
  },

  async markConversationRead(conversationId) {
    const me = mockSession.requireUser();
    const c = myConversation(conversationId);
    const now = new Date().toISOString();
    messages = messages.map((m) => (m.conversationId === c.id && !m.readAt && m.senderId !== me.id ? { ...m, readAt: now } : m));
    notifications = notifications.map((n) => (n.userId === me.id && n.conversationId === c.id && !n.readAt ? { ...n, readAt: now } : n));
  },

  async createCutRequest(input) {
    await delay(300);
    const me = mockSession.requireUser();
    if (me.role !== 'customer') throw new DataSourceError('forbidden', 'Bara kundkonton kan lägga förfrågningar.');
    const err = cutRequestError(input);
    if (err) throw new DataSourceError('invalid_input', err);
    const mine = cutRequests.filter((r) => r.customerId === me.id);
    if (mine.filter((r) => isRequestOpen(r)).length >= 3) {
      throw new DataSourceError('forbidden', 'Du kan ha högst 3 förfrågningar öppna samtidigt.');
    }
    const r: MockCutRequest = {
      id: `cr-${++seq}`,
      customerId: me.id,
      imageUrl: input.image ? demoImageUrl(input.image, 'portfolio') : undefined,
      budgetMinor: input.budgetMinor,
      wantedDate: input.wantedDate,
      area: input.area.trim(),
      city: input.city.trim(),
      locationType: input.locationType,
      clientele: input.clientele,
      note: input.note?.trim() || undefined,
      address: input.locationType === 'customer_home' ? input.address?.trim() : undefined,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    cutRequests = [r, ...cutRequests];
    return r.id;
  },

  async getMyCutRequests() {
    await delay(120);
    const me = mockSession.requireUser();
    return clone(
      cutRequests
        .filter((r) => r.customerId === me.id && r.status !== 'removed')
        .map((r): CutRequest => ({
          ...r,
          status: r.status === 'open' && !isRequestOpen(r) ? 'expired' : r.status === 'removed' ? 'cancelled' : r.status,
          offers: cutOffers
            .filter((o) => o.requestId === r.id && (o.status === 'sent' || o.status === 'accepted'))
            .map((o): CutOffer => {
              const b = findBarber(o.barberId);
              const s = b.services.find((x) => x.id === o.serviceId)!;
              return {
                id: o.id,
                barberId: b.id,
                barberName: b.displayName,
                barberAvatarUrl: b.avatarUrl || undefined,
                barberLevel: withLevel(b).level,
                ratingAverage: b.ratingAverage,
                ratingCount: b.ratingCount,
                serviceName: s.name,
                durationMinutes: s.durationMinutes,
                priceMinor: o.priceMinor,
                startsAt: o.startsAt,
                message: o.message,
                status: o.status as 'sent' | 'accepted',
              };
            }),
        })),
    );
  },

  async cancelCutRequest(id) {
    await delay(150);
    const me = mockSession.requireUser();
    const r = cutRequests.find((x) => x.id === id && x.customerId === me.id && x.status === 'open');
    if (!r) throw new DataSourceError('not_found', 'Det finns inte längre.');
    r.status = 'cancelled';
    r.address = undefined;
    cutOffers.forEach((o) => {
      if (o.requestId === id && o.status === 'sent') o.status = 'declined';
    });
  },

  async acceptCutOffer(offerId) {
    await delay(300);
    const me = mockSession.requireUser();
    const o = cutOffers.find((x) => x.id === offerId);
    const r = o && cutRequests.find((x) => x.id === o.requestId);
    if (!o || !r || r.customerId !== me.id) throw new DataSourceError('not_found', 'Det finns inte längre.');
    if (r.status !== 'open' || o.status !== 'sent') throw new DataSourceError('forbidden', 'Svaret gäller inte längre. Välj ett annat.');
    const b = findBarber(o.barberId);
    const s = b.services.find((x) => x.id === o.serviceId)!;
    const start = new Date(o.startsAt).getTime();
    const end = start + s.durationMinutes * 60_000;
    const clash = byBarber(b.id).some(
      (x) => BLOCKING_STATUSES.includes(x.status) && overlaps(start, end, new Date(x.startsAt).getTime(), new Date(x.endsAt).getTime()),
    );
    if (clash) throw new DataSourceError('slot_unavailable', 'Tyvärr, tiden blev precis bokad. Välj en annan.');
    const booking: Booking = {
      id: `bk-${++seq}`,
      barberId: b.id,
      customerId: me.id,
      customerName: me.fullName,
      serviceId: s.id,
      serviceName: s.name,
      priceMinor: o.priceMinor,
      durationMinutes: s.durationMinutes,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
      status: 'confirmed',
      locationType: r.locationType,
      createdAt: new Date().toISOString(),
    };
    bookings = [...bookings, booking];
    if (r.locationType === 'customer_home' && r.address) homeAddresses.set(booking.id, r.address);
    r.address = undefined;
    r.status = 'booked';
    r.bookingId = booking.id;
    cutOffers.forEach((x) => {
      if (x.requestId === r.id) x.status = x.id === o.id ? 'accepted' : x.status === 'sent' ? 'declined' : x.status;
    });
    notifyUser(b.profileId, 'cut_offer_accepted', booking, b.id);
    return clone(withBarber(booking));
  },

  async listOpenCutRequests() {
    await delay(150);
    mockSession.requireUser();
    const me = myBarber();
    if (!me || (me.status ?? 'active') !== 'active') throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    return clone(
      cutRequests
        .filter((r) => isRequestOpen(r))
        .sort((a, b) => a.wantedDate.localeCompare(b.wantedDate) || a.createdAt.localeCompare(b.createdAt))
        .map((r): OpenCutRequest => {
          const mine = cutOffers.find((o) => o.requestId === r.id && o.barberId === me.id);
          return {
            id: r.id,
            imageUrl: r.imageUrl,
            budgetMinor: r.budgetMinor,
            wantedDate: r.wantedDate,
            area: r.area,
            city: r.city,
            locationType: r.locationType,
            clientele: r.clientele,
            note: r.note,
            createdAt: r.createdAt,
            customerName: shortName(mockProfiles.get(r.customerId)?.fullName ?? 'Kund'),
            offerCount: cutOffers.filter((o) => o.requestId === r.id && o.status === 'sent').length,
            myOffer: mine ? { status: mine.status, priceMinor: mine.priceMinor, startsAt: mine.startsAt } : undefined,
          };
        }),
    );
  },

  async makeCutOffer({ requestId, serviceId, startsAt, priceMinor, message }) {
    await delay(250);
    mockSession.requireUser();
    const me = myBarber();
    if (!me || (me.status ?? 'active') !== 'active') throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    const r = cutRequests.find((x) => x.id === requestId);
    if (!r || !isRequestOpen(r)) throw new DataSourceError('not_found', 'Förfrågan är inte längre öppen.');
    if (!me.services.some((s) => s.id === serviceId && s.isActive)) throw new DataSourceError('not_found', 'Tjänsten erbjuds inte längre.');
    if (!serviceLocationsOf(me).includes(r.locationType)) throw new DataSourceError('invalid_input', 'Frisören klipper inte på den platsen. Välj en annan.');
    if (todayKey(new Date(startsAt)) !== r.wantedDate) throw new DataSourceError('invalid_input', 'Välj en tid samma dag som kunden önskar.');
    if (new Date(startsAt).getTime() < Date.now() + MIN_LEAD_TIME_MINUTES * 60_000) {
      throw new DataSourceError('slot_unavailable', 'Tiden ligger för nära i tid. Välj en senare tid.');
    }
    if (priceMinor < 5000 || priceMinor > 300000) throw new DataSourceError('invalid_input', 'Priset ska vara mellan 50 och 3 000 kr.');
    const existing = cutOffers.find((o) => o.requestId === requestId && o.barberId === me.id);
    if (existing?.status === 'accepted') throw new DataSourceError('forbidden', 'Svaret gäller inte längre. Välj ett annat.');
    const fields = { serviceId, startsAt, priceMinor, message: message?.trim() || undefined, status: 'sent' as const };
    if (existing) Object.assign(existing, fields);
    else cutOffers = [...cutOffers, { id: `co-${++seq}`, requestId, barberId: me.id, createdAt: new Date().toISOString(), ...fields }];
    const at = new Date(startsAt).toLocaleString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    notifications = [
      {
        id: `nt-${++seq}`,
        userId: r.customerId,
        type: 'cut_offer',
        title: 'Nytt svar på din förfrågan',
        body: `${me.displayName} kan ta den · ${priceMinor / 100} kr · ${at}`,
        barberId: me.id,
        createdAt: new Date().toISOString(),
      },
      ...notifications,
    ];
  },

  async withdrawCutOffer(requestId) {
    await delay(150);
    const me = myBarber();
    const o = me && cutOffers.find((x) => x.requestId === requestId && x.barberId === me.id && x.status === 'sent');
    if (!o) throw new DataSourceError('not_found', 'Det finns inte längre.');
    o.status = 'withdrawn';
  },

  async reportContent({ targetType, targetId, reason, details }) {
    await delay(250);
    const me = mockSession.requireUser();
    if (!['spam', 'offensive', 'fake', 'inappropriate_photo', 'scam', 'other'].includes(reason) || (details?.trim().length ?? 0) > 1000) {
      throw new DataSourceError('invalid_input', 'Kontrollera dina uppgifter.');
    }
    const own =
      (targetType === 'review' && reviews.find((r) => r.id === targetId)?.customerId === me.id) ||
      (targetType === 'barber' && myBarber()?.id === targetId);
    const message = targetType === 'message' ? messages.find((m) => m.id === targetId) : undefined;
    const canSeeMessage = (() => {
      if (!message || message.senderId === me.id) return false;
      try {
        myConversation(message.conversationId);
        return true;
      } catch {
        return false;
      }
    })();
    const exists =
      targetType === 'review' ? reviews.some((r) => r.id === targetId)
      : targetType === 'barber' ? barbers.some((b) => b.id === targetId)
      : targetType === 'message' ? canSeeMessage
      : true;
    if (own || !exists) throw new DataSourceError('not_found', 'Innehållet kan inte längre anmälas.');
    if (reports.some((r) => r.reporterId === me.id && r.targetType === targetType && r.targetId === targetId)) return;
    if (reports.filter((r) => r.reporterId === me.id && r.createdAt > Date.now() - 86_400_000).length >= 20) {
      throw new DataSourceError('forbidden', 'Du har skickat många anmälningar idag. Försök igen imorgon.');
    }
    reports.push({ reporterId: me.id, targetType, targetId, createdAt: Date.now() });
  },

  async getPayoutStatus(barberId) {
    requireOwnBarber(barberId);
    return null;
  },

  async startPayoutOnboarding() {
    mockSession.requireUser();
    throw new DataSourceError('not_configured', 'Utbetalningar kräver en riktig Cutline-server med Stripe kopplat. Finns inte i demon.');
  },

  async startIdentityVerification() {
    mockSession.requireUser();
    throw new DataSourceError('not_configured', 'BankID kräver en riktig Cutline-server. Finns inte i demon.');
  },

  async createBookingPayment() {
    mockSession.requireUser();
    throw new DataSourceError('not_configured', 'Kortbetalningar kräver en riktig Cutline-server med Stripe kopplat. Finns inte i demon.');
  },

  async setBookingOutcome(bookingId, outcome) {
    await delay(250);
    if (outcome !== 'completed' && outcome !== 'no_show') throw new DataSourceError('invalid_input', 'Välj genomförd eller uteblivet.');
    const b = bookings.find((x) => x.id === bookingId);
    if (b) requireOwnBarber(b.barberId);
    if (!b || b.status !== 'confirmed' || new Date(b.startsAt).getTime() > Date.now()) {
      throw new DataSourceError('forbidden', 'Bokningen kan inte längre ändras.');
    }
    return updateBooking(bookingId, { status: outcome });
  },

  async getMyLevelStats() {
    await delay(150);
    const me = mockSession.requireUser();
    const b = barbers.find((x) => x.profileId === me.id);
    if (!b) throw new DataSourceError('not_found', 'Hittade ingen frisörprofil.');
    return mockLevelStats(b, bookings, reviews);
  },

  async getNotifications(role) {
    await delay(150);
    const me = mockSession.requireUser();
    const types = notificationTypesFor(role);
    return clone(notifications.filter((n) => n.userId === me.id && types.includes(n.type)).slice(0, 50)).map(({ userId: _u, ...n }) => n);
  },

  async getUnreadCount(role) {
    const me = mockSession.userId;
    const types = notificationTypesFor(role);
    return me ? notifications.filter((n) => n.userId === me && !n.readAt && types.includes(n.type)).length : 0;
  },

  async markNotificationsRead(ids) {
    const me = mockSession.requireUser();
    const now = new Date().toISOString();
    notifications = notifications.map((n) => (n.userId === me.id && !n.readAt && (!ids || ids.includes(n.id)) ? { ...n, readAt: now } : n));
  },

  async registerPushToken(token) {
    const me = mockSession.requireUser();
    if (!/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{10,100}\]$/.test(token)) throw new DataSourceError('invalid_input', 'Kontrollera dina uppgifter.');
    pushTokens.set(token, me.id);
  },

  async unregisterPushToken(token) {
    const me = mockSession.requireUser();
    if (pushTokens.get(token) === me.id) pushTokens.delete(token);
  },
};

/** Test helper: reset in-memory state. */
export function __resetMockData() {
  barbers = clone(seedBarbers);
  bookings = clone(initialBookings);
  notifications = [];
  conversations = [];
  messages = [];
  cutRequests = [];
  cutOffers = [];
  homeAddresses.clear();
  reviews = clone(seedReviews);
  reports.length = 0;
  pushTokens.clear();
  mockSession.set(null);
}
