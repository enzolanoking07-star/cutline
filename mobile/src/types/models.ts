/**
 * Domain models. These mirror the planned Supabase tables (see docs/ARCHITECTURE.md),
 * using camelCase on the client; the data layer maps snake_case columns to these shapes.
 */

export type UserRole = 'customer' | 'barber' | 'admin';

export type ID = string;
export type ISODateString = string; // e.g. 2026-12-04T10:30:00.000Z

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface Profile {
  id: ID;
  role: UserRole;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  city?: string;
  createdAt: ISODateString;
  /** Set server-side after BankID verification (Phase 11). */
  identityVerifiedAt?: ISODateString;
  /** Booking updates by email (default on). */
  emailNotifications?: boolean;
}

export interface BarberService {
  id: ID;
  barberId: ID;
  name: string;
  description?: string;
  durationMinutes: number;
  /** Price in minor units (öre) to avoid floating point errors. */
  priceMinor: number;
  isActive: boolean;
}

export interface PortfolioItem {
  id: ID;
  barberId: ID;
  imageUrl: string;
  caption?: string;
}

/** Weekly working hours. weekday: 0 = Sunday ... 6 = Saturday. Times are "HH:mm" local. */
export interface WorkingHours {
  weekday: number;
  start: string;
  end: string;
}

export interface Review {
  id: ID;
  bookingId: ID;
  barberId: ID;
  customerId: ID;
  customerName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  createdAt: ISODateString;
  /** The barber's public reply, if any. */
  reply?: string;
  repliedAt?: ISODateString;
}

export type ReportTarget = 'review' | 'barber' | 'profile' | 'message' | 'cut_request';
export type ReportReason = 'spam' | 'offensive' | 'fake' | 'inappropriate_photo' | 'scam' | 'other';

export type BarberStatus = 'pending_review' | 'active' | 'suspended';

/** Who a barber cuts. */
export type Clientele = 'men' | 'women' | 'kids';

/** Where a cut happens: at the barber's, at the customer's home, or agreed in the chat. */
export type ServiceLocation = 'salon' | 'customer_home' | 'agreed';

/** The exact place of one booking, shown only to its two parties (server-checked). */
export interface BookingPlace {
  locationType: ServiceLocation;
  /** Null until the server allows it (e.g. the barber has not confirmed yet). */
  address: string | null;
}

export interface Barber {
  id: ID;
  profileId: ID;
  /** Only active barbers are publicly listed. Defaults to active when absent. */
  status?: BarberStatus;
  displayName: string;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  yearsExperience: number;
  specialties: string[];
  /** Who the barber cuts; absent means men. */
  clientele?: Clientele[];
  /** Where the barber cuts; absent means at the barber's place. */
  serviceLocations?: ServiceLocation[];
  /** Public rows hold no street address (it is private); only the owner's form fills it. */
  address: string;
  area: string;
  city: string;
  location: GeoPoint;
  ratingAverage: number;
  ratingCount: number;
  profileViews: number;
  isVerified: boolean;
  /** BankID-verified identity (set server-side). */
  identityVerified?: boolean;
  /** Accepts card payments through Stripe Connect (set by the Stripe webhook). */
  cardPaymentsEnabled?: boolean;
  /** Level 1–5 earned from activity in the app (set server-side, see lib/levels). */
  level?: number;
  createdAt: ISODateString;
  services: BarberService[];
  portfolio: PortfolioItem[];
  workingHours: WorkingHours[];
}

export type BookingStatus =
  | 'pending' // requested by customer, awaiting barber
  | 'confirmed'
  | 'rejected'
  | 'cancelled_by_customer'
  | 'cancelled_by_barber'
  | 'completed'
  | 'no_show';

export interface Booking {
  id: ID;
  barberId: ID;
  customerId: ID;
  customerName: string;
  serviceId: ID;
  /** Snapshot of the service name and price at booking time. */
  serviceName: string;
  priceMinor: number;
  durationMinutes: number;
  startsAt: ISODateString;
  endsAt: ISODateString;
  status: BookingStatus;
  /** Where the cut happens; absent means at the barber's place. */
  locationType?: ServiceLocation;
  note?: string;
  createdAt: ISODateString;
  /** Joined for the customer's view; absent if the barber profile is no longer visible. */
  barberName?: string;
  barberAvatarUrl?: string;
  /** The customer's review of this booking, if written. */
  review?: { id: ID; rating: number };
  /** Whether the barber can take card payments (Stripe Connect ready). */
  barberAcceptsCards?: boolean;
  /** Card payment for this booking, if one was started. */
  payment?: { status: PaymentStatus };
}

/** Mirrors public.payment_status (Stripe PaymentIntent states, plus refunded). */
export type PaymentStatus =
  | 'requires_payment_method'
  | 'requires_confirmation'
  | 'requires_action'
  | 'processing'
  | 'succeeded'
  | 'canceled'
  | 'refunded';

/** What the app needs to open Stripe's PaymentSheet for a booking. */
export interface BookingPaymentIntent {
  clientSecret: string;
  amountMinor: number;
}

/** What the app needs to know about the signed-in user, resolved server-side. */
export interface SessionContext {
  userId: ID;
  role: UserRole;
  fullName: string;
  barberId?: ID;
  barberStatus?: BarberStatus;
}

export interface NewBarberProfile {
  displayName: string;
  area: string;
  city: string;
  address: string;
  location: GeoPoint;
  bio?: string;
  yearsExperience?: number;
}

export interface TimeSlot {
  startsAt: ISODateString;
  endsAt: ISODateString;
  available: boolean;
}

export type SortOption = 'recommended' | 'distance' | 'price_low' | 'rating';

export interface BarberSearchFilters {
  query?: string;
  maxPriceMinor?: number;
  minRating?: number;
  maxDistanceKm?: number;
  availableToday?: boolean;
  clientele?: Clientele;
  sort?: SortOption;
  /** Where distances are measured from. Defaults to Stockholm Central. */
  near?: GeoPoint;
  /** Page size (max 50) and offset. */
  limit?: number;
  offset?: number;
}

export interface SearchResult {
  items: BarberListItem[];
  /** Matches before pagination. */
  total: number;
}

/** Barber enriched with client-side computed fields for listing screens. */
export interface BarberListItem extends Barber {
  distanceKm: number;
  fromPriceMinor: number;
  nextAvailable?: ISODateString;
  isNew: boolean;
}

/** A photo picked and prepared on the device (resized, JPEG), ready to upload. */
/**
 * A customer's "cut request": what they want (photo, budget, day, area).
 * Barbers answer with a time and price; the customer picks one answer.
 */
export type CutRequestStatus = 'open' | 'booked' | 'cancelled' | 'expired';

export interface CutOffer {
  id: ID;
  barberId: ID;
  barberName: string;
  barberAvatarUrl?: string;
  barberLevel?: number;
  ratingAverage: number;
  ratingCount: number;
  serviceName: string;
  durationMinutes: number;
  priceMinor: number;
  startsAt: ISODateString;
  message?: string;
  status: 'sent' | 'accepted';
}

/** The customer's own view of a request. */
export interface CutRequest {
  id: ID;
  imageUrl?: string;
  budgetMinor: number;
  /** Calendar day, YYYY-MM-DD. */
  wantedDate: string;
  area: string;
  city: string;
  locationType: ServiceLocation;
  clientele: Clientele;
  note?: string;
  status: CutRequestStatus;
  bookingId?: ID;
  createdAt: ISODateString;
  /** The customer's own home address (home visits only); never shown to barbers. */
  address?: string;
  offers: CutOffer[];
}

/** A barber's view of an open request: the area only, never an address. */
export interface OpenCutRequest {
  id: ID;
  imageUrl?: string;
  budgetMinor: number;
  wantedDate: string;
  area: string;
  city: string;
  locationType: ServiceLocation;
  clientele: Clientele;
  note?: string;
  createdAt: ISODateString;
  customerName: string;
  offerCount: number;
  myOffer?: { status: 'sent' | 'accepted' | 'declined' | 'withdrawn'; priceMinor: number; startsAt: ISODateString };
}

export interface NewCutRequest {
  image?: LocalImage;
  budgetMinor: number;
  wantedDate: string;
  area: string;
  city: string;
  locationType: ServiceLocation;
  clientele: Clientele;
  note?: string;
  /** Required for a home visit. */
  address?: string;
}

export interface LocalImage {
  /** Displayable URI (file://, blob: or data:). */
  uri: string;
  /** JPEG bytes as base64 (no data: prefix). */
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
}

export type BarberImageKind = 'avatar' | 'cover';

export type NotificationType =
  | 'booking_requested'
  | 'booking_confirmed'
  | 'booking_declined'
  | 'booking_expired'
  | 'booking_cancelled'
  | 'booking_reminder'
  | 'review_request'
  | 'review_received'
  | 'review_reply'
  | 'barber_approved'
  | 'barber_suspended'
  | 'chat_request'
  | 'chat_accepted'
  | 'chat_declined'
  | 'chat_message'
  | 'cut_offer'
  | 'cut_offer_accepted';

export interface AppNotification {
  id: ID;
  type: NotificationType;
  title: string;
  body: string;
  bookingId?: ID;
  barberId?: ID;
  conversationId?: ID;
  readAt?: ISODateString;
  createdAt: ISODateString;
}

/**
 * A chat between a customer and a barber. The customer asks with a first message;
 * the barber accepts or declines. Only accepted chats take more messages, and the
 * barber can close a chat again (declined).
 */
export type ChatStatus = 'pending' | 'accepted' | 'declined';

export interface Conversation {
  id: ID;
  barberId: ID;
  customerId: ID;
  status: ChatStatus;
  /** Which side the signed-in user is on. */
  mySide: 'customer' | 'barber';
  /** The other party: the barber's name, or the customer's short name ("Erik S."). */
  otherName: string;
  otherAvatarUrl: string;
  lastMessage?: string;
  lastMessageAt: ISODateString;
  lastSenderIsMe: boolean;
  unreadCount: number;
  createdAt: ISODateString;
}

export interface ChatMessage {
  id: ID;
  conversationId: ID;
  senderId: ID;
  body: string;
  mine: boolean;
  readAt?: ISODateString;
  createdAt: ISODateString;
}

/** Barber's Stripe Connect status (no account ids or bank details reach the app). */
export interface PayoutStatus {
  connected: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
}
