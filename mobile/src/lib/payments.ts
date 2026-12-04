import type { Booking } from '@/types/models';

/**
 * What the customer can do about paying a booking by card.
 *  - pay:        confirmed, barber takes cards, not paid yet, not over
 *  - processing: Stripe is still confirming (bank redirects, webhook pending)
 *  - paid / refunded: final states shown as labels
 *  - null:       nothing to show (pay at the appointment)
 */
export type PaymentState = 'pay' | 'processing' | 'paid' | 'refunded' | null;

export function paymentState(b: Booking, cardPayments: boolean, now: Date = new Date()): PaymentState {
  const status = b.payment?.status;
  if (status === 'succeeded') return 'paid';
  if (status === 'refunded') return 'refunded';
  if (!cardPayments) return null;
  if (status === 'processing') return 'processing';
  if (b.status !== 'confirmed' || !b.barberAcceptsCards) return null;
  if (new Date(b.endsAt).getTime() <= now.getTime()) return null;
  return 'pay';
}

/** Text for the cancel confirmation when money is involved. */
export function cancelRefundNote(b: Booking): string | null {
  const status = b.payment?.status;
  if (status === 'succeeded' || status === 'processing') return 'Your card payment will be refunded in full to the same card (usually within 5–10 days).';
  return null;
}
