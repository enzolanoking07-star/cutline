import type { SupabaseClient } from '@supabase/supabase-js';
import { decodeBase64 } from '@/lib/base64';
import { bucketForBarberImage, MediaKind, MEDIA_RULES, ownStoragePath, storagePath } from '@/lib/mediaRules';
import { notificationTypesFor } from '@/lib/notifications';
import type { AppNotification, BarberListItem, ChatMessage, Conversation, GeoPoint, LocalImage, ServiceLocation, SessionContext } from '@/types/models';
import type { DataSource } from '../dataSource';
import { DataSourceError } from '../dataSource';
import { toDataSourceError } from '../errors';
import {
  BARBER_SELECT,
  BOOKING_SELECT,
  BarberRow,
  BookingRow,
  CutRequestRow,
  mapCutRequest,
  mapOpenCutRequest,
  OpenCutRequestRow,
  localDay,
  media,
  mapBarber,
  mapBooking,
  mapPortfolio,
  mapProfile,
  mapReview,
  PortfolioRow,
  mapService,
  ProfileRow,
  ReviewRow,
  SearchRow,
  ServiceRow,
  setMediaBaseUrl,
} from './rows';

interface ContextRow {
  user_id: string;
  role: SessionContext['role'];
  full_name: string;
  barber_id: string | null;
  barber_status: SessionContext['barberStatus'] | null;
}

interface Options {
  /** Where distances are measured from (device location arrives in Phase 7). */
  getUserLocation: () => GeoPoint;
  /** Project URL, used to build public image URLs from Storage paths. */
  supabaseUrl?: string;
}

interface NotificationRow {
  id: string;
  type: AppNotification['type'];
  title: string;
  body: string;
  booking_id: string | null;
  barber_id: string | null;
  conversation_id?: string | null;
  read_at: string | null;
  created_at: string;
}
const mapNotification = (r: NotificationRow): AppNotification => ({
  id: r.id,
  type: r.type,
  title: r.title,
  body: r.body,
  bookingId: r.booking_id ?? undefined,
  barberId: r.barber_id ?? undefined,
  conversationId: r.conversation_id ?? undefined,
  readAt: r.read_at ?? undefined,
  createdAt: r.created_at,
});

interface ConversationRow {
  id: string;
  barber_id: string;
  customer_id: string;
  status: Conversation['status'];
  my_side: Conversation['mySide'];
  other_name: string | null;
  other_avatar_url: string | null;
  last_message: string | null;
  last_message_at: string;
  last_sender_is_me: boolean | null;
  unread_count: number;
  created_at: string;
}
interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

function toStorageError(e: { message?: string; statusCode?: string | number } | null): DataSourceError {
  const msg = (e?.message ?? '').toLowerCase();
  if (String(e?.statusCode) === '413' || msg.includes('too large') || msg.includes('exceeded the maximum')) {
    return new DataSourceError('invalid_input', 'Bilden är för stor. Välj en mindre.');
  }
  if (msg.includes('mime') || msg.includes('not supported')) return new DataSourceError('invalid_input', 'Bara JPEG-, PNG- och WebP-bilder kan laddas upp.');
  if (msg.includes('network') || msg.includes('fetch')) return new DataSourceError('network', 'Ingen anslutning. Kontrollera internet och försök igen.');
  return new DataSourceError('unknown', 'Bilden kunde inte laddas upp. Försök igen.');
}

const mapConversation = (r: ConversationRow): Conversation => ({
  id: r.id,
  barberId: r.barber_id,
  customerId: r.customer_id,
  status: r.status,
  mySide: r.my_side,
  otherName: r.other_name ?? '',
  otherAvatarUrl: media(r.other_avatar_url),
  lastMessage: r.last_message ?? undefined,
  lastMessageAt: r.last_message_at,
  lastSenderIsMe: !!r.last_sender_is_me,
  unreadCount: r.unread_count ?? 0,
  createdAt: r.created_at,
});

const mapMessage = (r: MessageRow, me: string): ChatMessage => ({
  id: r.id,
  conversationId: r.conversation_id,
  senderId: r.sender_id,
  body: r.body,
  mine: r.sender_id === me,
  readAt: r.read_at ?? undefined,
  createdAt: r.created_at,
});

/** Unwraps a Supabase response, converting errors to DataSourceError. */
/** For functions that return nothing: only the error matters. */
function check(res: { error: unknown }): void {
  if (res.error) throw toDataSourceError(res.error);
}

function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw toDataSourceError(res.error);
  if (res.data == null) throw new DataSourceError('not_found', 'Hittades inte.');
  return res.data;
}

/**
 * DataSource backed by Supabase. Reads go through RLS-protected tables; every
 * state change that has business rules (bookings, hours) goes through a database
 * function that validates it server-side.
 */
export function createSupabaseDataSource(db: SupabaseClient, opts: Options): DataSource {
  if (opts.supabaseUrl) setMediaBaseUrl(opts.supabaseUrl);

  async function requireUser() {
    const { data, error } = await db.auth.getUser();
    if (error || !data.user) throw new DataSourceError('not_authenticated', 'Logga in för att fortsätta.');
    return data.user;
  }

  /** Calls an Edge Function that answers { url } (Stripe onboarding, BankID). */
  async function invokeForUrl(fn: string): Promise<string> {
    await requireUser();
    const { data, error } = await db.functions.invoke<{ url?: string }>(fn, { method: 'POST', body: {} });
    if (error) {
      const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
      const body = await ctx?.json?.().catch(() => undefined);
      throw toDataSourceError({ message: body?.error ?? 'unknown' });
    }
    if (!data?.url || !/^https:\/\//.test(data.url)) throw new DataSourceError('unknown', 'Något gick fel. Försök igen.');
    return data.url;
  }

  /** Uploads to "<bucket>/<user id>/…" (the only folder Storage policies let the user write). */
  async function upload(kind: MediaKind, image: LocalImage, bucket: string = MEDIA_RULES[kind].bucket) {
    const user = await requireUser();
    if (image.mimeType !== 'image/jpeg' || image.sizeBytes > MEDIA_RULES[kind].maxBytes) {
      throw new DataSourceError('invalid_input', 'Bilden är för stor. Välj en mindre.');
    }
    const path = storagePath(user.id, kind);
    const { error } = await db.storage
      .from(bucket)
      .upload(path, decodeBase64(image.base64), { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
    if (error) throw toStorageError(error as { message?: string; statusCode?: string });
    return { bucket, path, userId: user.id };
  }

  /** Best effort: an orphaned file is harmless and is removed with the account. */
  function removeQuietly(bucket: string, path: string | undefined) {
    if (!path) return;
    db.storage.from(bucket).remove([path]).then(() => undefined, () => undefined);
  }

  /** Runs `attach` after uploading; deletes the upload again if attaching fails. */
  async function uploadAndAttach<T>(kind: MediaKind, image: LocalImage, attach: (path: string) => PromiseLike<T>, bucket?: string): Promise<T> {
    const up = await upload(kind, image, bucket);
    try {
      return await attach(up.path);
    } catch (e) {
      removeQuietly(up.bucket, up.path);
      throw e;
    }
  }

  async function loadConversation(id: string): Promise<Conversation | undefined> {
    const rows = unwrap<ConversationRow[]>(await db.rpc('get_my_conversations', { p_id: id }));
    return rows[0] ? mapConversation(rows[0]) : undefined;
  }
  async function requireConversation(id: string): Promise<Conversation> {
    const c = await loadConversation(id);
    if (!c) throw new DataSourceError('not_found', 'Chatten hittades inte.');
    return c;
  }

  async function fetchBarber(id: string) {
    return mapBarber(unwrap<BarberRow>(await db.from('barbers').select(BARBER_SELECT).eq('id', id).single()));
  }

  return {
    async searchBarbers(f) {
      const here = f.near ?? opts.getUserLocation();
      const ranked = unwrap<SearchRow[]>(
        await db.rpc('search_barbers', {
          p_lat: here.latitude,
          p_lng: here.longitude,
          p_query: f.query?.trim() || null,
          p_max_price_minor: f.maxPriceMinor ?? null,
          p_min_rating: f.minRating ?? null,
          p_max_distance_km: f.maxDistanceKm ?? null,
          p_available_today: f.availableToday ?? false,
          p_sort: f.sort ?? 'recommended',
          p_limit: f.limit ?? 20,
          p_offset: f.offset ?? 0,
          p_clientele: f.clientele ?? null,
        }),
      );
      if (ranked.length === 0) return { items: [], total: 0 };
      const rows = unwrap<BarberRow[]>(await db.from('barbers').select(BARBER_SELECT).in('id', ranked.map((r) => r.barber_id)));
      const byId = new Map(rows.map((r) => [r.id, mapBarber(r)]));
      const items = ranked.flatMap((r): BarberListItem[] => {
        const b = byId.get(r.barber_id);
        if (!b) return [];
        b.services = b.services.filter((s) => s.isActive);
        return [{ ...b, distanceKm: r.distance_km, fromPriceMinor: r.from_price_minor, nextAvailable: r.next_available ?? undefined, isNew: r.is_new }];
      });
      return { items, total: Number(ranked[0].total_count ?? items.length) };
    },

    async getBarber(id) {
      const res = await db.from('barbers').select(BARBER_SELECT).eq('id', id).maybeSingle();
      if (res.error) throw toDataSourceError(res.error);
      if (!res.data) return undefined;
      // Fire-and-forget: view counting must never block or break the profile screen.
      db.rpc('increment_profile_view', { p_barber_id: id }).then(() => undefined, () => undefined);
      return mapBarber(res.data as BarberRow);
    },

    async getReviews(barberId) {
      const rows = unwrap<ReviewRow[]>(
        await db.from('reviews').select('*').eq('barber_id', barberId).order('created_at', { ascending: false }).limit(30),
      );
      return rows.map(mapReview);
    },

    async getSlots(_barberId, serviceId, date) {
      const rows = unwrap<{ starts_at: string; ends_at: string; available: boolean }[]>(
        await db.rpc('get_available_slots', { p_service_id: serviceId, p_day: localDay(date) }),
      );
      return rows.map((r) => ({ startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(), available: r.available }));
    },

    async getMyContext() {
      const { data: session } = await db.auth.getSession();
      if (!session.session) return null;
      const rows = unwrap<ContextRow[]>(await db.rpc('get_my_context'));
      const r = rows[0];
      if (!r) return null;
      return {
        userId: r.user_id,
        role: r.role,
        fullName: r.full_name,
        barberId: r.barber_id ?? undefined,
        barberStatus: r.barber_status ?? undefined,
      };
    },

    async switchMyRole(role) {
      await requireUser();
      unwrap(await db.rpc('switch_my_role', { p_role: role }));
    },

    async getMyProfile() {
      const user = await requireUser();
      const row = unwrap<ProfileRow>(await db.from('profiles').select('*').eq('id', user.id).single());
      return mapProfile(row, user.email ?? '');
    },

    async updateMyProfile(patch) {
      const user = await requireUser();
      const row: Record<string, unknown> = {};
      if (patch.fullName !== undefined) row.full_name = patch.fullName;
      if (patch.phone !== undefined) row.phone = patch.phone || null;
      if (patch.city !== undefined) row.city = patch.city || null;
      if (patch.emailNotifications !== undefined) row.email_notifications = patch.emailNotifications;
      const res = await db.from('profiles').update(row).eq('id', user.id).select('*').maybeSingle();
      if (res.error) throw toDataSourceError(res.error);
      if (!res.data) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
      return mapProfile(res.data as ProfileRow, user.email ?? '');
    },

    async createBarberProfile(input) {
      await requireUser();
      // profile_id defaults to auth.uid(); RLS checks the caller has the barber role.
      // status defaults to pending_review and is not writable by the client.
      const res = await db
        .from('barbers')
        .insert({
          display_name: input.displayName,
          bio: input.bio ?? '',
          years_experience: input.yearsExperience ?? 0,
          address: input.address,
          area: input.area,
          city: input.city,
          latitude: input.location.latitude,
          longitude: input.location.longitude,
        })
        .select(BARBER_SELECT)
        .single();
      if (res.error) throw toDataSourceError(res.error);
      return mapBarber(res.data as BarberRow);
    },

    async getMyBookings() {
      const user = await requireUser();
      const rows = unwrap<BookingRow[]>(
        await db.from('bookings').select(BOOKING_SELECT).eq('customer_id', user.id).order('starts_at', { ascending: true }),
      );
      return rows.map(mapBooking);
    },

    async createBooking({ serviceId, startsAt, note, locationType, customerAddress }) {
      const row = unwrap<BookingRow>(
        await db.rpc('create_booking', {
          p_service_id: serviceId,
          p_starts_at: startsAt,
          p_note: note ?? null,
          p_location_type: locationType ?? 'salon',
          p_customer_address: locationType === 'customer_home' ? (customerAddress ?? null) : null,
        }),
      );
      return mapBooking(row);
    },

    async getBookingPlace(bookingId) {
      const rows = unwrap<{ location_type: string; address: string | null }[]>(
        await db.rpc('get_booking_place', { p_booking_id: bookingId }),
      );
      const r = rows[0];
      return { locationType: (r?.location_type ?? 'salon') as ServiceLocation, address: r?.address ?? null };
    },

    async cancelBooking(bookingId) {
      return mapBooking(unwrap<BookingRow>(await db.rpc('cancel_booking', { p_booking_id: bookingId })));
    },

    async getBarberBookings(barberId) {
      const rows = unwrap<BookingRow[]>(
        await db.from('bookings').select(BOOKING_SELECT).eq('barber_id', barberId).order('starts_at', { ascending: true }),
      );
      return rows.map(mapBooking);
    },

    async respondToBooking(bookingId, accept) {
      return mapBooking(unwrap<BookingRow>(await db.rpc('respond_to_booking', { p_booking_id: bookingId, p_accept: accept })));
    },

    async updateBarberProfile(barberId, patch) {
      const row: Record<string, unknown> = {};
      if (patch.displayName !== undefined) row.display_name = patch.displayName;
      if (patch.bio !== undefined) row.bio = patch.bio;
      if (patch.address !== undefined) row.address = patch.address;
      if (patch.area !== undefined) row.area = patch.area;
      if (patch.specialties !== undefined) row.specialties = patch.specialties;
      if (patch.clientele !== undefined) row.clientele = patch.clientele;
      if (patch.serviceLocations !== undefined) row.service_locations = patch.serviceLocations;
      if (patch.yearsExperience !== undefined) row.years_experience = patch.yearsExperience;
      if (patch.city !== undefined) row.city = patch.city;
      if (patch.location !== undefined) {
        row.latitude = patch.location.latitude;
        row.longitude = patch.location.longitude;
      }
      const res = await db.from('barbers').update(row).eq('id', barberId).select(BARBER_SELECT).maybeSingle();
      if (res.error) throw toDataSourceError(res.error);
      // RLS filters rows you do not own: zero rows updated means not allowed.
      if (!res.data) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
      return mapBarber(res.data as BarberRow);
    },

    async getMyBarberLocation() {
      await requireUser();
      const rows = unwrap<{ address: string; latitude: number | null; longitude: number | null }[]>(
        await db.rpc('get_my_barber_location'),
      );
      const r = rows[0];
      if (!r) return null;
      return { address: r.address, location: { latitude: r.latitude ?? 0, longitude: r.longitude ?? 0 } };
    },

    async upsertService(barberId, s) {
      const fields = {
        name: s.name,
        description: s.description ?? null,
        duration_minutes: s.durationMinutes,
        price_minor: s.priceMinor,
        is_active: s.isActive,
      };
      const res = s.id
        ? await db.from('barber_services').update(fields).eq('id', s.id).eq('barber_id', barberId).select('*').maybeSingle()
        : await db.from('barber_services').insert({ ...fields, barber_id: barberId }).select('*').single();
      if (res.error) throw toDataSourceError(res.error);
      if (!res.data) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
      return mapService(res.data as ServiceRow);
    },

    async removeService(barberId, serviceId) {
      // Soft delete: historical bookings keep referencing the service.
      const res = await db.from('barber_services').update({ is_active: false }).eq('id', serviceId).eq('barber_id', barberId).select('id');
      if (res.error) throw toDataSourceError(res.error);
      if (!res.data?.length) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
    },

    async setWorkingHours(barberId, hours) {
      const res = await db.rpc('set_working_hours', {
        p_barber_id: barberId,
        p_hours: hours.map((h) => ({ weekday: h.weekday, start: h.start, end: h.end })),
      });
      if (res.error) throw toDataSourceError(res.error);
    },

    async setMyAvatar(image) {
      const user = await requireUser();
      const before = unwrap<ProfileRow>(await db.from('profiles').select('*').eq('id', user.id).single());
      const call = (path: string | null) => db.rpc('set_my_avatar', { p_path: path }).then((r) => unwrap<ProfileRow>(r));
      const row = image ? await uploadAndAttach('avatar', image, call) : await call(null);
      removeQuietly('avatars', ownStoragePath(before.avatar_url, 'avatars', user.id));
      return mapProfile(row, user.email ?? '');
    },

    async setBarberImage(barberId, kind, image) {
      const user = await requireUser();
      const bucket = bucketForBarberImage(kind);
      const before = unwrap<BarberRow>(await db.from('barbers').select('avatar_url, cover_url').eq('id', barberId).single());
      const previous = kind === 'avatar' ? before.avatar_url : before.cover_url;
      const call = (path: string | null) =>
        db.rpc('set_barber_image', { p_barber_id: barberId, p_kind: kind, p_path: path }).then((r) => unwrap<BarberRow>(r));
      if (image) await uploadAndAttach(kind, image, call, bucket);
      else await call(null);
      removeQuietly(bucket, ownStoragePath(previous, bucket, user.id));
      return fetchBarber(barberId);
    },

    async addPortfolioPhoto(barberId, image, caption) {
      const row = await uploadAndAttach('portfolio', image, (path) =>
        db.rpc('add_portfolio_photo', { p_barber_id: barberId, p_path: path, p_caption: caption?.trim() || null }).then((r) => unwrap<PortfolioRow>(r)),
      );
      return mapPortfolio(row);
    },

    async removePortfolioPhoto(barberId, itemId) {
      const user = await requireUser();
      const res = await db.from('barber_portfolio').delete().eq('id', itemId).eq('barber_id', barberId).select('image_url');
      if (res.error) throw toDataSourceError(res.error);
      const rows = (res.data ?? []) as { image_url: string }[];
      if (!rows.length) throw new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
      removeQuietly('portfolio', ownStoragePath(rows[0].image_url, 'portfolio', user.id));
    },

    async submitReview(bookingId, rating, comment) {
      return mapReview(unwrap<ReviewRow>(await db.rpc('submit_review', { p_booking_id: bookingId, p_rating: rating, p_comment: comment })));
    },

    async replyToReview(reviewId, reply) {
      return mapReview(unwrap<ReviewRow>(await db.rpc('reply_to_review', { p_review_id: reviewId, p_reply: reply })));
    },

    async getConversations() {
      const { data } = await db.auth.getSession();
      if (!data.session) return [];
      const rows = unwrap<ConversationRow[]>(await db.rpc('get_my_conversations'));
      return rows.map(mapConversation);
    },

    getConversation: loadConversation,

    async getMessages(conversationId) {
      const user = await requireUser();
      const rows = unwrap<MessageRow[]>(
        await db.from('messages').select('id, conversation_id, sender_id, body, read_at, created_at')
          .eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(200),
      );
      return rows.reverse().map((r) => mapMessage(r, user.id));
    },

    async requestChat(barberId, message) {
      const id = unwrap<string>(await db.rpc('request_chat', { p_barber_id: barberId, p_message: message }));
      return requireConversation(id);
    },

    async respondToChat(conversationId, accept) {
      unwrap<string>(await db.rpc('respond_chat_request', { p_conversation_id: conversationId, p_accept: accept }));
      return requireConversation(conversationId);
    },

    async sendMessage(conversationId, body) {
      const user = await requireUser();
      const text = body.trim();
      if (!text || text.length > 2000) throw new DataSourceError('invalid_input', 'Meddelandet får vara högst 2 000 tecken.');
      const res = await db.from('messages').insert({ conversation_id: conversationId, body: text })
        .select('id, conversation_id, sender_id, body, read_at, created_at').single();
      // RLS refuses messages in chats that are not open.
      if (res.error && (res.error as { code?: string }).code === '42501') throw new DataSourceError('forbidden', 'Chatten är stängd.');
      return mapMessage(unwrap<MessageRow>(res), user.id);
    },

    async markConversationRead(conversationId) {
      const res = await db.rpc('mark_conversation_read', { p_conversation_id: conversationId });
      if (res.error) throw toDataSourceError(res.error);
    },

    async createCutRequest(input) {
      await requireUser();
      const call = (path: string | null) =>
        db
          .rpc('create_cut_request', {
            p_image_path: path,
            p_budget_minor: input.budgetMinor,
            p_wanted_date: input.wantedDate,
            p_area: input.area,
            p_city: input.city,
            p_location_type: input.locationType,
            p_clientele: input.clientele,
            p_note: input.note ?? null,
            p_address: input.locationType === 'customer_home' ? (input.address ?? null) : null,
          })
          .then((r) => unwrap<string>(r));
      return input.image ? uploadAndAttach('portfolio', input.image, call) : call(null);
    },

    async getMyCutRequests() {
      await requireUser();
      return unwrap<CutRequestRow[]>(await db.rpc('get_my_cut_requests')).map(mapCutRequest);
    },

    async cancelCutRequest(requestId) {
      check(await db.rpc('cancel_cut_request', { p_request_id: requestId }));
    },

    async acceptCutOffer(offerId) {
      return mapBooking(unwrap<BookingRow>(await db.rpc('accept_cut_offer', { p_offer_id: offerId })));
    },

    async listOpenCutRequests() {
      await requireUser();
      return unwrap<OpenCutRequestRow[]>(await db.rpc('list_open_cut_requests')).map(mapOpenCutRequest);
    },

    async makeCutOffer({ requestId, serviceId, startsAt, priceMinor, message }) {
      unwrap(
        await db.rpc('make_cut_offer', {
          p_request_id: requestId,
          p_service_id: serviceId,
          p_starts_at: startsAt,
          p_price_minor: priceMinor,
          p_message: message?.trim() || null,
        }),
      );
    },

    async withdrawCutOffer(requestId) {
      check(await db.rpc('withdraw_cut_offer', { p_request_id: requestId }));
    },

    async reportContent({ targetType, targetId, reason, details }) {
      const res = await db.rpc('report_content', { p_target_type: targetType, p_target_id: targetId, p_reason: reason, p_details: details ?? null });
      if (res.error) throw toDataSourceError(res.error);
    },

    async getPayoutStatus(barberId) {
      const res = await db.from('barber_payment_accounts').select('charges_enabled, payouts_enabled, details_submitted').eq('barber_id', barberId).maybeSingle();
      if (res.error) throw toDataSourceError(res.error);
      if (!res.data) return null;
      return { connected: true, chargesEnabled: res.data.charges_enabled, payoutsEnabled: res.data.payouts_enabled, detailsSubmitted: res.data.details_submitted };
    },

    async startPayoutOnboarding() {
      return invokeForUrl('stripe-connect-onboarding');
    },

    async startIdentityVerification() {
      return invokeForUrl('bankid-start');
    },

    async createBookingPayment(bookingId) {
      await requireUser();
      const { data, error } = await db.functions.invoke<{ clientSecret?: string; amountMinor?: number }>('stripe-create-payment-intent', {
        method: 'POST',
        body: { bookingId },
      });
      if (error) {
        const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
        const body = await ctx?.json?.().catch(() => undefined);
        throw toDataSourceError({ message: body?.error ?? 'unknown' });
      }
      if (!data?.clientSecret || !/^pi_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/.test(data.clientSecret) || typeof data.amountMinor !== 'number') {
        throw new DataSourceError('unknown', 'Något gick fel. Försök igen.');
      }
      return { clientSecret: data.clientSecret, amountMinor: data.amountMinor };
    },

    async setBookingOutcome(bookingId, outcome) {
      return mapBooking(unwrap<BookingRow>(await db.rpc('set_booking_outcome', { p_booking_id: bookingId, p_outcome: outcome })));
    },

    async getMyLevelStats() {
      type Row = {
        completed: number; repeat_customers: number; five_star: number; four_star: number; low_star: number;
        barber_cancellations: number; upheld_reports: number; rating_average: number | string; rating_count: number;
      };
      const rows = unwrap<Row[]>(await db.rpc('my_barber_level'));
      const r = rows[0];
      if (!r) throw new DataSourceError('not_found', 'Hittade ingen frisörprofil.');
      return {
        completed: r.completed,
        repeatCustomers: r.repeat_customers,
        fiveStar: r.five_star,
        fourStar: r.four_star,
        lowStar: r.low_star,
        barberCancellations: r.barber_cancellations,
        upheldReports: r.upheld_reports,
        ratingAverage: Number(r.rating_average),
        ratingCount: r.rating_count,
      };
    },

    async getNotifications(role) {
      await requireUser();
      const rows = unwrap<NotificationRow[]>(
        await db.from('notifications').select('*').in('type', notificationTypesFor(role)).order('created_at', { ascending: false }).limit(50),
      );
      return rows.map(mapNotification);
    },

    async getUnreadCount(role) {
      const { data } = await db.auth.getSession();
      if (!data.session) return 0;
      const res = await db.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null).in('type', notificationTypesFor(role));
      if (res.error) throw toDataSourceError(res.error);
      return res.count ?? 0;
    },

    async markNotificationsRead(ids) {
      const res = await db.rpc('mark_notifications_read', { p_ids: ids ?? null });
      if (res.error) throw toDataSourceError(res.error);
    },

    async registerPushToken(token, platform) {
      const res = await db.rpc('register_push_token', { p_token: token, p_platform: platform });
      if (res.error) throw toDataSourceError(res.error);
    },

    async unregisterPushToken(token) {
      const res = await db.rpc('unregister_push_token', { p_token: token });
      if (res.error) throw toDataSourceError(res.error);
    },
  };
}
