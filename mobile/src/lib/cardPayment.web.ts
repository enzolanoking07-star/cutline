import type { CardPaymentResult } from './cardPayment';

/** Stripe's PaymentSheet is native-only; the web preview pays at the appointment. */
export async function payWithCard(_clientSecret: string): Promise<CardPaymentResult> {
  return { status: 'unavailable', message: 'Card payment is available in the iOS and Android apps.' };
}
