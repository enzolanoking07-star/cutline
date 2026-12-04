import type {
  Barber,
  BarberListItem,
  BarberSearchFilters,
  BarberService,
  Booking,
  Profile,
  Review,
  TimeSlot,
  WorkingHours,
} from '@/types/models';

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
  searchBarbers(filters: BarberSearchFilters): Promise<BarberListItem[]>;
  getBarber(id: string): Promise<Barber | undefined>;
  getReviews(barberId: string): Promise<Review[]>;
  /** `date` is interpreted as a local calendar day. */
  getSlots(barberId: string, serviceId: string, date: Date): Promise<TimeSlot[]>;

  // Customer
  getCurrentCustomer(): Promise<Profile>;
  getCustomerBookings(customerId: string): Promise<Booking[]>;
  createBooking(input: { barberId: string; serviceId: string; startsAt: string; customerId: string; note?: string }): Promise<Booking>;
  cancelBooking(bookingId: string, by: 'customer' | 'barber'): Promise<Booking>;

  // Barber
  getBarberBookings(barberId: string): Promise<Booking[]>;
  respondToBooking(bookingId: string, accept: boolean): Promise<Booking>;
  updateBarberProfile(
    barberId: string,
    patch: Partial<Pick<Barber, 'displayName' | 'bio' | 'address' | 'area' | 'specialties' | 'yearsExperience'>>,
  ): Promise<Barber>;
  upsertService(barberId: string, service: Omit<BarberService, 'barberId'>): Promise<BarberService>;
  removeService(barberId: string, serviceId: string): Promise<void>;
  setWorkingHours(barberId: string, hours: WorkingHours[]): Promise<void>;
}

export type DataSourceErrorCode =
  | 'not_found'
  | 'slot_unavailable'
  | 'forbidden'
  | 'invalid_input'
  | 'not_authenticated'
  | 'network'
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
