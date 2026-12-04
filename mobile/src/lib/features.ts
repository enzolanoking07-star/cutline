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

/** Public support address (Phase 12). Empty until set for the launch build. */
export const supportEmail = (process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '').trim();

/** A mailto: link for support, or null when no valid address is configured. */
export function supportMailto(email: string = supportEmail, subject = 'Cutline support'): string | null {
  const addr = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return null;
  return `mailto:${addr}?subject=${encodeURIComponent(subject)}`;
}
