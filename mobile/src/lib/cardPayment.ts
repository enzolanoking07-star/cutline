import { initPaymentSheet, initStripe, presentPaymentSheet } from '@stripe/stripe-react-native';
import { stripePublishableKey } from '@/lib/features';

/**
 * Opens Stripe's PaymentSheet for a PaymentIntent created by the server. Card details go
 * straight from the device to Stripe; the app never sees them. The booking's payment row
 * is updated by Stripe's webhook, not by this function.
 */
export type CardPaymentResult =
  | { status: 'paid' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string }
  | { status: 'unavailable'; message: string };

let initialised = false;

export async function payWithCard(clientSecret: string): Promise<CardPaymentResult> {
  if (!stripePublishableKey) return { status: 'unavailable', message: 'Kortbetalning är inte inställd i den här versionen.' };
  if (!initialised) {
    await initStripe({ publishableKey: stripePublishableKey, urlScheme: 'cutline' });
    initialised = true;
  }
  const init = await initPaymentSheet({
    paymentIntentClientSecret: clientSecret,
    merchantDisplayName: 'Cutline',
    returnURL: 'cutline://stripe-redirect',
  });
  if (init.error) return { status: 'failed', message: init.error.localizedMessage ?? init.error.message };
  const res = await presentPaymentSheet();
  if (res.error) {
    return res.error.code === 'Canceled' ? { status: 'cancelled' } : { status: 'failed', message: res.error.localizedMessage ?? res.error.message };
  }
  return { status: 'paid' };
}
