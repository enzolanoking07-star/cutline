import { resolveMediaUrl } from '@/lib/mediaRules';
import type { Barber, BarberService, Clientele, Booking, CutRequest, OpenCutRequest, ServiceLocation, PaymentStatus, PortfolioItem, Profile, Review, WorkingHours } from '@/types/models';

/**
 * Row shapes returned by PostgREST (snake_case) and mappers to app models.
 * Hand-written for now; can be replaced by `supabase gen types typescript` once a project exists.
 */
export interface ServiceRow {
  id: string;
  barber_id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_minor: number;
  is_active: boolean;
  sort_order: number;
}
export interface PortfolioRow {
  id: string;
  barber_id: string;
  image_url: string;
  caption: string | null;
  sort_order: number;
}
export interface AvailabilityRow {
  weekday: number;
  start_time: string; // "HH:MM:SS"
  end_time: string;
}
export interface BarberRow {
  id: string;
  profile_id: string | null;
  display_name: string;
  bio: string;
  years_experience: number;
  specialties: string[];
  clientele?: string[] | null;
  service_locations?: string[] | null;
  address: string;
  area: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  avatar_url: string | null;
  cover_url: string | null;
  is_verified: boolean;
  identity_verified_at?: string | null;
  card_payments_enabled?: boolean;
  level?: number;
  status?: Barber['status'];
  rating_average: number | string;
  rating_count: number;
  profile_views: number;
  created_at: string;
  barber_services?: ServiceRow[];
  barber_portfolio?: PortfolioRow[];
  availability?: AvailabilityRow[];
}
export interface BookingRow {
  id: string;
  barber_id: string;
  customer_id: string | null;
  service_id: string;
  service_name: string;
  price_minor: number;
  duration_minutes: number;
  starts_at: string;
  ends_at: string;
  status: Booking['status'];
  location_type?: string | null;
  note: string | null;
  created_at: string;
  customer?: { full_name: string } | null;
  barber?: { display_name: string; avatar_url: string | null; card_payments_enabled?: boolean } | null;
  review?: { id: string; rating: number } | { id: string; rating: number }[] | null;
  payment?: { status: PaymentStatus } | { status: PaymentStatus }[] | null;
}
export interface ReviewRow {
  id: string;
  booking_id: string;
  barber_id: string;
  customer_id: string;
  author_name: string;
  rating: number;
  comment: string;
  created_at: string;
  reply?: string | null;
  replied_at?: string | null;
}
export interface ProfileRow {
  id: string;
  role: Profile['role'];
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  city: string | null;
  created_at: string;
  identity_verified_at?: string | null;
  email_notifications?: boolean;
}
export interface SearchRow {
  barber_id: string;
  distance_km: number;
  from_price_minor: number;
  fair_rating: number;
  next_available: string | null;
  is_new: boolean;
  score: number;
  total_count?: number | string;
}

/** PostgREST select for a full barber with related rows. */
export const BARBER_SELECT = '*, barber_services(*), barber_portfolio(*), availability(weekday, start_time, end_time)';
export const BOOKING_SELECT =
  '*, customer:profiles!bookings_customer_id_fkey(full_name), barber:barbers!bookings_barber_id_fkey(display_name, avatar_url, card_payments_enabled), review:reviews(id, rating), payment:payments(status)';

const hhmm = (t: string) => t.slice(0, 5);

/** Supabase project URL, used to turn stored Storage paths into public image URLs. */
let mediaBaseUrl = '';
export function setMediaBaseUrl(url: string) {
  mediaBaseUrl = url;
}
export const media = (v: string | null | undefined) => resolveMediaUrl(v, mediaBaseUrl);

export const mapService = (r: ServiceRow): BarberService => ({
  id: r.id,
  barberId: r.barber_id,
  name: r.name,
  description: r.description ?? undefined,
  durationMinutes: r.duration_minutes,
  priceMinor: r.price_minor,
  isActive: r.is_active,
});

export const mapPortfolio = (r: PortfolioRow): PortfolioItem => ({
  id: r.id,
  barberId: r.barber_id,
  imageUrl: media(r.image_url),
  caption: r.caption ?? undefined,
});

export const mapHours = (r: AvailabilityRow): WorkingHours => ({ weekday: r.weekday, start: hhmm(r.start_time), end: hhmm(r.end_time) });

export function mapBarber(r: BarberRow): Barber {
  const bySort = <T extends { sort_order: number }>(a: T, b: T) => a.sort_order - b.sort_order;
  return {
    id: r.id,
    profileId: r.profile_id ?? '',
    status: r.status,
    displayName: r.display_name,
    avatarUrl: media(r.avatar_url),
    coverUrl: media(r.cover_url),
    bio: r.bio,
    yearsExperience: r.years_experience,
    specialties: r.specialties ?? [],
    clientele: (r.clientele ?? ['men']) as Clientele[],
    serviceLocations: (r.service_locations ?? ['salon']) as ServiceLocation[],
    address: r.address,
    area: r.area,
    city: r.city,
    location: { latitude: r.latitude ?? 0, longitude: r.longitude ?? 0 },
    ratingAverage: Number(r.rating_average),
    ratingCount: r.rating_count,
    profileViews: r.profile_views,
    isVerified: r.is_verified,
    identityVerified: !!r.identity_verified_at,
    cardPaymentsEnabled: !!r.card_payments_enabled,
    level: r.level ?? 1,
    createdAt: r.created_at,
    services: [...(r.barber_services ?? [])].sort(bySort).map(mapService),
    portfolio: [...(r.barber_portfolio ?? [])].sort(bySort).map(mapPortfolio),
    workingHours: (r.availability ?? []).map(mapHours).sort((a, b) => a.weekday - b.weekday),
  };
}

export const mapBooking = (r: BookingRow): Booking => ({
  id: r.id,
  barberId: r.barber_id,
  customerId: r.customer_id ?? '',
  customerName: r.customer?.full_name || (r.customer_id ? 'Kund' : 'Raderat konto'),
  serviceId: r.service_id,
  serviceName: r.service_name,
  priceMinor: r.price_minor,
  durationMinutes: r.duration_minutes,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  status: r.status,
  locationType: (r.location_type ?? 'salon') as ServiceLocation,
  note: r.note ?? undefined,
  createdAt: r.created_at,
  barberName: r.barber?.display_name,
  barberAvatarUrl: media(r.barber?.avatar_url) || undefined,
  review: (Array.isArray(r.review) ? r.review[0] : r.review) ?? undefined,
  barberAcceptsCards: !!r.barber?.card_payments_enabled,
  payment: (Array.isArray(r.payment) ? r.payment[0] : r.payment) ?? undefined,
});

export const mapReview = (r: ReviewRow): Review => ({
  id: r.id,
  bookingId: r.booking_id,
  barberId: r.barber_id,
  customerId: r.customer_id,
  customerName: r.author_name || 'Kund',
  rating: Math.min(5, Math.max(1, r.rating)) as Review['rating'],
  comment: r.comment,
  createdAt: r.created_at,
  reply: r.reply ?? undefined,
  repliedAt: r.replied_at ?? undefined,
});

export const mapProfile = (r: ProfileRow, email: string): Profile => ({
  id: r.id,
  role: r.role,
  fullName: r.full_name,
  email,
  phone: r.phone ?? undefined,
  avatarUrl: media(r.avatar_url) || undefined,
  city: r.city ?? undefined,
  createdAt: r.created_at,
  identityVerifiedAt: r.identity_verified_at ?? undefined,
  emailNotifications: r.email_notifications ?? true,
});

/** Local calendar day as YYYY-MM-DD (not UTC). */
export function localDay(d: Date): string {
  const p = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------------------------------------------------------------------------
// Cut requests
// ---------------------------------------------------------------------------
export interface CutOfferJson {
  id: string;
  barber_id: string;
  barber_name: string;
  barber_avatar: string | null;
  barber_level: number | null;
  rating_average: number | string | null;
  rating_count: number | null;
  service_name: string;
  duration_minutes: number;
  price_minor: number;
  starts_at: string;
  message: string | null;
  status: 'sent' | 'accepted';
}
export interface CutRequestRow {
  id: string;
  image_path: string | null;
  budget_minor: number;
  wanted_date: string;
  area: string;
  city: string;
  location_type: string;
  clientele: string;
  note: string | null;
  status: string;
  booking_id: string | null;
  created_at: string;
  address: string | null;
  offers: CutOfferJson[] | null;
}
export interface OpenCutRequestRow {
  id: string;
  image_path: string | null;
  budget_minor: number;
  wanted_date: string;
  area: string;
  city: string;
  location_type: string;
  clientele: string;
  note: string | null;
  created_at: string;
  customer_name: string;
  offer_count: number | string;
  my_offer_status: string | null;
  my_offer_price: number | null;
  my_offer_starts_at: string | null;
}

export const mapCutRequest = (r: CutRequestRow): CutRequest => ({
  id: r.id,
  imageUrl: media(r.image_path) || undefined,
  budgetMinor: r.budget_minor,
  wantedDate: r.wanted_date,
  area: r.area,
  city: r.city,
  locationType: r.location_type as ServiceLocation,
  clientele: r.clientele as Clientele,
  note: r.note ?? undefined,
  status: r.status as CutRequest['status'],
  bookingId: r.booking_id ?? undefined,
  createdAt: r.created_at,
  address: r.address ?? undefined,
  offers: (r.offers ?? []).map((o) => ({
    id: o.id,
    barberId: o.barber_id,
    barberName: o.barber_name,
    barberAvatarUrl: media(o.barber_avatar) || undefined,
    barberLevel: o.barber_level ?? undefined,
    ratingAverage: Number(o.rating_average ?? 0),
    ratingCount: o.rating_count ?? 0,
    serviceName: o.service_name,
    durationMinutes: o.duration_minutes,
    priceMinor: o.price_minor,
    startsAt: o.starts_at,
    message: o.message ?? undefined,
    status: o.status,
  })),
});

export const mapOpenCutRequest = (r: OpenCutRequestRow): OpenCutRequest => ({
  id: r.id,
  imageUrl: media(r.image_path) || undefined,
  budgetMinor: r.budget_minor,
  wantedDate: r.wanted_date,
  area: r.area,
  city: r.city,
  locationType: r.location_type as ServiceLocation,
  clientele: r.clientele as Clientele,
  note: r.note ?? undefined,
  createdAt: r.created_at,
  customerName: r.customer_name,
  offerCount: Number(r.offer_count),
  myOffer:
    r.my_offer_status && r.my_offer_price != null && r.my_offer_starts_at
      ? { status: r.my_offer_status as NonNullable<OpenCutRequest['myOffer']>['status'], priceMinor: r.my_offer_price, startsAt: r.my_offer_starts_at }
      : undefined,
});
