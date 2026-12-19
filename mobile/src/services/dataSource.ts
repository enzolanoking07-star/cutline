import type {
  AppNotification,
  PayoutStatus,
  ReportReason,
  ReportTarget,
  Barber,
  BarberSearchFilters,
  BarberService,
  BarberImageKind,
  Booking,
  BookingPaymentIntent,
  BookingPlace,
  ChatMessage,
  CutRequest,
  GeoPoint,
  Conversation,
  LocalImage,
  NewBarberProfile,
  NewCutRequest,
  OpenCutRequest,
  PortfolioItem,
  Profile,
  Review,
  SearchResult,
  ServiceLocation,
  SessionContext,
  TimeSlot,
  UserRole,
  WorkingHours,
} from '@/types/models';
import type { LevelStats } from '@/lib/levels';

/**
 * The single contract between UI and backend.
 *
 * Phase 1–3 use `mockDataSource` (in-memory). Phase 4 adds `supabaseDataSource`
 * implementing the same interface, so screens do not change. Booking mutations will
 * call Postgres RPC functions / Edge Functions that validate server-side; the client
 * never writes booking rows directly.
 */
export interface DataSource {
  // Discovery
  searchBarbers(filters: BarberSearchFilters): Promise<SearchResult>;
  getBarber(id: string): Promise<Barber | undefined>;
  getReviews(barberId: string): Promise<Review[]>;
  /** `date` is interpreted as a local calendar day. */
  getSlots(barberId: string, serviceId: string, date: Date): Promise<TimeSlot[]>;

  // Signed-in user. Identity always comes from the server session, never from arguments.
  /** Role and barber profile of the signed-in user, or null when signed out. */
  getMyContext(): Promise<SessionContext | null>;
  /** Switch the signed-in account between customer and barber (server-checked). */
  switchMyRole(role: 'customer' | 'barber'): Promise<void>;
  getMyProfile(): Promise<Profile>;
  updateMyProfile(patch: Partial<Pick<Profile, 'fullName' | 'phone' | 'city' | 'emailNotifications'>>): Promise<Profile>;
  /** Barber onboarding: creates the user's barber profile in `pending_review`. */
  createBarberProfile(input: NewBarberProfile): Promise<Barber>;

  // Customer
  getMyBookings(): Promise<Booking[]>;
  createBooking(input: {
    barberId: string;
    serviceId: string;
    startsAt: string;
    note?: string;
    locationType?: ServiceLocation;
    /** Required for a home visit. Kept private; only the two parties see it. */
    customerAddress?: string;
  }): Promise<Booking>;
  /** The exact place of a booking, for its customer or barber. */
  getBookingPlace(bookingId: string): Promise<BookingPlace>;
  cancelBooking(bookingId: string, by: 'customer' | 'barber'): Promise<Booking>;

  // Barber
  getBarberBookings(barberId: string): Promise<Booking[]>;
  respondToBooking(bookingId: string, accept: boolean): Promise<Booking>;
  updateBarberProfile(
    barberId: string,
    patch: Partial<Pick<Barber, 'displayName' | 'bio' | 'address' | 'area' | 'city' | 'location' | 'specialties' | 'clientele' | 'serviceLocations' | 'yearsExperience'>>,
  ): Promise<Barber>;
  /** The barber's own exact address and position (private; not on the public row). */
  getMyBarberLocation(): Promise<{ address: string; location: GeoPoint } | null>;
  upsertService(barberId: string, service: Omit<BarberService, 'barberId'>): Promise<BarberService>;
  removeService(barberId: string, serviceId: string): Promise<void>;
  setWorkingHours(barberId: string, hours: WorkingHours[]): Promise<void>;

  // Media. Files are uploaded to the user's own Storage folder, then attached by a
  // server function that checks the upload exists and belongs to the caller.
  /** Personal profile photo; null removes it. */
  setMyAvatar(image: LocalImage | null): Promise<Profile>;
  /** Barber avatar or cover image; null removes it. */
  setBarberImage(barberId: string, kind: BarberImageKind, image: LocalImage | null): Promise<Barber>;
  addPortfolioPhoto(barberId: string, image: LocalImage, caption?: string): Promise<PortfolioItem>;
  removePortfolioPhoto(barberId: string, itemId: string): Promise<void>;

  // Reviews (customer: own completed bookings only; barber: reply to own reviews)
  submitReview(bookingId: string, rating: number, comment: string): Promise<Review>;
  /** Empty text removes the reply. */
  replyToReview(reviewId: string, reply: string): Promise<Review>;

  // Chat. A customer asks with a first message; the barber accepts or declines.
  getConversations(): Promise<Conversation[]>;
  getConversation(id: string): Promise<Conversation | undefined>;
  /** Oldest first, at most the latest 200. */
  getMessages(conversationId: string): Promise<ChatMessage[]>;
  /** Customer: asks to chat. Returns the open chat instead if there already is one. */
  requestChat(barberId: string, message: string): Promise<Conversation>;
  /** Barber: accept or decline a request; also reopens or closes an earlier chat. */
  respondToChat(conversationId: string, accept: boolean): Promise<Conversation>;
  /** Only in accepted chats. */
  sendMessage(conversationId: string, body: string): Promise<ChatMessage>;
  /** Marks the other party's messages, and the chat's notifications, as read. */
  markConversationRead(conversationId: string): Promise<void>;

  // Moderation
  // Cut requests (customer posts, barbers answer, customer picks one)
  createCutRequest(input: NewCutRequest): Promise<string>;
  getMyCutRequests(): Promise<CutRequest[]>;
  cancelCutRequest(requestId: string): Promise<void>;
  /** Turns the chosen answer into a confirmed booking. */
  acceptCutOffer(offerId: string): Promise<Booking>;
  listOpenCutRequests(): Promise<OpenCutRequest[]>;
  makeCutOffer(input: { requestId: string; serviceId: string; startsAt: string; priceMinor: number; message?: string }): Promise<void>;
  withdrawCutOffer(requestId: string): Promise<void>;

  reportContent(input: { targetType: ReportTarget; targetId: string; reason: ReportReason; details?: string }): Promise<void>;

  // Phase 11 (prepared; available only when the server has provider secrets)
  /** Barber: Stripe Connect status, or null if onboarding was never started. */
  getPayoutStatus(barberId: string): Promise<PayoutStatus | null>;
  /** Barber: one-time Stripe-hosted onboarding URL. */
  startPayoutOnboarding(): Promise<string>;
  /** Any user: identity provider URL for BankID verification. */
  startIdentityVerification(): Promise<string>;
  /** Creates (or reuses) the Stripe PaymentIntent for the customer's confirmed booking. */
  createBookingPayment(bookingId: string): Promise<BookingPaymentIntent>;

  /** Barber: the counts behind the signed-in barber's level (see lib/levels). */
  getMyLevelStats(): Promise<LevelStats>;

  // Booking outcome (barber, after the appointment started)
  setBookingOutcome(bookingId: string, outcome: 'completed' | 'no_show'): Promise<Booking>;

  // Notifications (created server-side by triggers; the app only reads and marks read)
  /** With a role, only that role's kinds of notifications (see notificationTypesFor). */
  getNotifications(role?: UserRole): Promise<AppNotification[]>;
  getUnreadCount(role?: UserRole): Promise<number>;
  /** Marks the given notifications, or all, as read. */
  markNotificationsRead(ids?: string[]): Promise<void>;
  registerPushToken(token: string, platform: 'ios' | 'android' | 'web'): Promise<void>;
  unregisterPushToken(token: string): Promise<void>;
}

export type DataSourceErrorCode =
  | 'not_found'
  | 'slot_unavailable'
  | 'forbidden'
  | 'invalid_input'
  | 'not_authenticated'
  | 'network'
  | 'not_configured'
  | 'unknown';

/** Errors thrown by any DataSource. `message` is safe to show to users. */
export class DataSourceError extends Error {
  constructor(
    public code: DataSourceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DataSourceError';
  }
}
