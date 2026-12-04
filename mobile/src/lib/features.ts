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
