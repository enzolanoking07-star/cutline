/**
 * Build-time feature flags (public, no secrets). Turn on only after the matching
 * Edge Functions and provider secrets are live (see supabase/README.md, Phase 11).
 */
export const features = {
  /** Stripe Connect payouts for barbers (and, later, card payments). */
  payments: process.env.EXPO_PUBLIC_PAYMENTS_ENABLED === 'true',
  /** BankID identity verification through an OIDC provider. */
  bankid: process.env.EXPO_PUBLIC_BANKID_ENABLED === 'true',
};

/** Stripe publishable key (pk_…; public by design). Card payments need it plus `payments`. */
export const stripePublishableKey = /^pk_(test|live)_[A-Za-z0-9]+$/.test(process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '')
  ? (process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY as string)
  : '';

/** Customers can pay bookings by card in the app. */
export const cardPaymentsEnabled = features.payments && stripePublishableKey !== '';

/** Public support address (Phase 12). Empty until set for the launch build. */
export const supportEmail = (process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '').trim();

/** A mailto: link for support, or null when no valid address is configured. */
export function supportMailto(email: string = supportEmail, subject = 'Cutline support'): string | null {
  const addr = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return null;
  return `mailto:${addr}?subject=${encodeURIComponent(subject)}`;
}

/** An https:// address, or '' when the value is missing or not a safe web link. */
export function httpsUrl(value: string | undefined): string {
  const v = (value ?? '').trim();
  try {
    return new URL(v).protocol === 'https:' ? v : '';
  } catch {
    return '';
  }
}

/** The site's own copy of a legal page (the web build publishes docs/legal there), or '' without a site address. */
export function sitePage(site: string | undefined, slug: string): string {
  const base = httpsUrl(site);
  return base ? `${new URL(base).origin}/${slug}` : '';
}

const site = process.env.EXPO_PUBLIC_SITE_URL;

/** Public pages with the privacy policy and terms: an explicit address, else the page on the site. */
export const legalUrls = {
  privacy: httpsUrl(process.env.EXPO_PUBLIC_PRIVACY_URL) || sitePage(site, 'integritetspolicy'),
  terms: httpsUrl(process.env.EXPO_PUBLIC_TERMS_URL) || sitePage(site, 'anvandarvillkor'),
  barberTerms: httpsUrl(process.env.EXPO_PUBLIC_BARBER_TERMS_URL) || sitePage(site, 'frisorvillkor'),
};
