import { DataSourceError, DataSourceErrorCode } from './dataSource';

/**
 * Maps the machine-readable error messages raised by the database functions
 * (see supabase/migrations/*_functions.sql) to app error codes and user-facing text.
 */
const SERVER_ERRORS: Record<string, [DataSourceErrorCode, string]> = {
  not_authenticated: ['not_authenticated', 'Please sign in to continue.'],
  slot_unavailable: ['slot_unavailable', 'Sorry, this time was just taken. Please pick another.'],
  too_soon: ['slot_unavailable', 'This time is too soon to book. Please pick a later time.'],
  too_far_ahead: ['invalid_input', 'You can book up to 90 days ahead.'],
  outside_working_hours: ['slot_unavailable', 'This time is outside the barber’s working hours.'],
  invalid_time: ['invalid_input', 'Please pick one of the listed times.'],
  service_unavailable: ['not_found', 'This service is no longer offered.'],
  cannot_book_self: ['forbidden', 'You cannot book yourself.'],
  too_many_pending: ['forbidden', 'You have too many open requests. Wait for a reply or cancel one first.'],
  note_too_long: ['invalid_input', 'The note can be at most 200 characters.'],
  booking_not_actionable: ['forbidden', 'This booking can no longer be changed.'],
  review_not_allowed: ['forbidden', 'You can only review your own completed bookings.'],
  review_window_closed: ['forbidden', 'Reviews must be written within 60 days.'],
  already_reviewed: ['forbidden', 'You have already reviewed this booking.'],
  review_hidden: ['forbidden', 'This review has been hidden by moderators.'],
  invalid_target: ['not_found', 'This content can no longer be reported.'],
  rate_limited: ['forbidden', 'You have sent many reports today. Please try again tomorrow.'],
  payments_not_configured: ['not_configured', 'Card payments and payouts are not available yet.'],
  bankid_not_configured: ['not_configured', 'BankID verification is not available yet.'],
  booking_not_payable: ['forbidden', 'This booking cannot be paid by card.'],
  barber_cannot_accept_cards: ['forbidden', 'This barber does not take card payments yet. Pay at the appointment.'],
  already_paid: ['forbidden', 'This booking is already paid.'],
  payments_unavailable: ['network', 'Stripe could not be reached. Please try again in a moment.'],
  bankid_unavailable: ['network', 'BankID could not be reached. Please try again in a moment.'],
  invalid_rating: ['invalid_input', 'Rating must be between 1 and 5.'],
  invalid_hours: ['invalid_input', 'Please check your working hours.'],
  forbidden: ['forbidden', 'You are not allowed to do that.'],
  invalid_input: ['invalid_input', 'Please check your input.'],
  invalid_outcome: ['invalid_input', 'Please choose completed or no-show.'],
  invalid_image: ['invalid_input', 'That image could not be used. Please try another photo.'],
  portfolio_full: ['invalid_input', 'Your portfolio is full (24 photos). Remove one to add another.'],
};

interface PgLikeError {
  message?: string;
  code?: string;
}

export function toDataSourceError(err: unknown): DataSourceError {
  if (err instanceof DataSourceError) return err;
  const e = (err ?? {}) as PgLikeError;
  const known = e.message ? SERVER_ERRORS[e.message] : undefined;
  if (known) return new DataSourceError(known[0], known[1]);
  if (e.code === '42501') return new DataSourceError('forbidden', 'You are not allowed to do that.');
  if (e.code === '23505') return new DataSourceError('invalid_input', 'This already exists.');
  if (e.code === 'PGRST116') return new DataSourceError('not_found', 'Not found.');
  if (e.code === '23514' || e.code === '22P02') return new DataSourceError('invalid_input', 'Some of the information is not valid.');
  if (e.message?.includes('Failed to fetch') || e.message?.includes('Network request failed')) {
    return new DataSourceError('network', 'No connection. Check your internet and try again.');
  }
  return new DataSourceError('unknown', 'Something went wrong. Please try again.');
}
