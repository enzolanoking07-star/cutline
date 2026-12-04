import type { SupabaseClient } from '@supabase/supabase-js';
import type { BarberListItem, GeoPoint, SessionContext } from '@/types/models';
import type { DataSource } from '../dataSource';
import { DataSourceError } from '../dataSource';
import { toDataSourceError } from '../errors';
import {
  BARBER_SELECT,
  BOOKING_SELECT,
  BarberRow,
  BookingRow,
  localDay,
  mapBarber,
  mapBooking,
  mapProfile,
  mapReview,
  mapService,
  ProfileRow,
  ReviewRow,
  SearchRow,
  ServiceRow,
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
}

/** Unwraps a Supabase response, converting errors to DataSourceError. */
function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw toDataSourceError(res.error);
  if (res.data == null) throw new DataSourceError('not_found', 'Not found.');
  return res.data;
}

/**
 * DataSource backed by Supabase. Reads go through RLS-protected tables; every
 * state change that has business rules (bookings, hours) goes through a database
 * function that validates it server-side.
 */
export function createSupabaseDataSource(db: SupabaseClient, opts: Options): DataSource {
  async function requireUser() {
    const { data, error } = await db.auth.getUser();
    if (error || !data.user) throw new DataSourceError('not_authenticated', 'Please sign in to continue.');
    return data.user;
  }

  return {
    async searchBarbers(f) {
      const here = opts.getUserLocation();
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
        }),
      );
      if (ranked.length === 0) return [];
      const rows = unwrap<BarberRow[]>(await db.from('barbers').select(BARBER_SELECT).in('id', ranked.map((r) => r.barber_id)));
      const byId = new Map(rows.map((r) => [r.id, mapBarber(r)]));
      return ranked.flatMap((r): BarberListItem[] => {
        const b = byId.get(r.barber_id);
        if (!b) return [];
        b.services = b.services.filter((s) => s.isActive);
        return [{ ...b, distanceKm: r.distance_km, fromPriceMinor: r.from_price_minor, nextAvailable: r.next_available ?? undefined, isNew: r.is_new }];
      });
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
      const res = await db.from('profiles').update(row).eq('id', user.id).select('*').maybeSingle();
      if (res.error) throw toDataSourceError(res.error);
      if (!res.data) throw new DataSourceError('forbidden', 'You are not allowed to do that.');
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

    async createBooking({ serviceId, startsAt, note }) {
      const row = unwrap<BookingRow>(await db.rpc('create_booking', { p_service_id: serviceId, p_starts_at: startsAt, p_note: note ?? null }));
      return mapBooking(row);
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
      if (patch.yearsExperience !== undefined) row.years_experience = patch.yearsExperience;
      const res = await db.from('barbers').update(row).eq('id', barberId).select(BARBER_SELECT).maybeSingle();
      if (res.error) throw toDataSourceError(res.error);
      // RLS filters rows you do not own: zero rows updated means not allowed.
      if (!res.data) throw new DataSourceError('forbidden', 'You are not allowed to do that.');
      return mapBarber(res.data as BarberRow);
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
      if (!res.data) throw new DataSourceError('forbidden', 'You are not allowed to do that.');
      return mapService(res.data as ServiceRow);
    },

    async removeService(barberId, serviceId) {
      // Soft delete: historical bookings keep referencing the service.
      const res = await db.from('barber_services').update({ is_active: false }).eq('id', serviceId).eq('barber_id', barberId).select('id');
      if (res.error) throw toDataSourceError(res.error);
      if (!res.data?.length) throw new DataSourceError('forbidden', 'You are not allowed to do that.');
    },

    async setWorkingHours(barberId, hours) {
      const res = await db.rpc('set_working_hours', {
        p_barber_id: barberId,
        p_hours: hours.map((h) => ({ weekday: h.weekday, start: h.start, end: h.end })),
      });
      if (res.error) throw toDataSourceError(res.error);
    },
  };
}
