import type { AuthError as SupabaseAuthError, SupabaseClient, User } from '@supabase/supabase-js';
import { AuthError, AuthService, AuthUser } from './authService';

/**
 * Supabase Auth: email + password, with 6-digit email codes (OTP) for sign-up
 * verification and password reset. Requires the "Confirm signup" and "Återställ lösenord"
 * email templates to include {{ .Token }} (see supabase/README.md).
 */
const toUser = (u: User): AuthUser => ({ id: u.id, email: u.email ?? '' });

export function toAuthError(e: unknown): AuthError {
  if (e instanceof AuthError) return e;
  const err = (e ?? {}) as Partial<SupabaseAuthError> & { message?: string; code?: string; status?: number };
  const msg = (err.message ?? '').toLowerCase();
  const code = err.code ?? '';
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return new AuthError('invalid_credentials', 'Fel e-post eller lösenord.');
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return new AuthError('email_not_verified', 'Verifiera din e-post först.');
  }
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered')) {
    return new AuthError('email_taken', 'Det finns redan ett konto med den här e-posten.');
  }
  if (code === 'otp_expired' || msg.includes('token has expired') || msg.includes('invalid')) {
    return new AuthError('invalid_code', 'Koden är ogiltig eller har gått ut. Begär en ny.');
  }
  if (code === 'weak_password' || msg.includes('password should')) {
    return new AuthError('weak_password', 'Välj ett starkare lösenord (minst 8 tecken, bokstäver och siffror).');
  }
  if (err.status === 429 || code === 'over_email_send_rate_limit' || msg.includes('rate limit')) {
    return new AuthError('rate_limited', 'För många försök. Vänta en minut och försök igen.');
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return new AuthError('network', 'Ingen anslutning. Kontrollera internet och försök igen.');
  }
  return new AuthError('unknown', 'Något gick fel. Försök igen.');
}

export function createSupabaseAuth(db: SupabaseClient): AuthService {
  return {
    async getUser() {
      // getSession reads the persisted session locally; the server re-validates on every request (RLS).
      const { data } = await db.auth.getSession();
      return data.session?.user ? toUser(data.session.user) : null;
    },

    onChange(listener) {
      const { data } = db.auth.onAuthStateChange((_event, session) => listener(session?.user ? toUser(session.user) : null));
      return () => data.subscription.unsubscribe();
    },

    async signIn(email, password) {
      const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.user) throw toAuthError(error);
      return toUser(data.user);
    },

    async signUp({ email, password, fullName, role }) {
      const { data, error } = await db.auth.signUp({
        email: email.trim(),
        password,
        // Read by the handle_new_user() trigger; 'admin' is ignored server-side.
        options: { data: { full_name: fullName.trim(), role } },
      });
      if (error) throw toAuthError(error);
      return data.session?.user ? toUser(data.session.user) : null;
    },

    async verifyEmail(email, code) {
      const { data, error } = await db.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
      if (error || !data.user) throw toAuthError(error ?? { code: 'otp_expired' });
      return toUser(data.user);
    },

    async resendVerification(email) {
      const { error } = await db.auth.resend({ type: 'signup', email: email.trim() });
      if (error) throw toAuthError(error);
    },

    async requestPasswordReset(email) {
      const { error } = await db.auth.resetPasswordForEmail(email.trim());
      if (error) throw toAuthError(error);
    },

    async resetPassword(email, code, newPassword) {
      const { data, error } = await db.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' });
      if (error || !data.user) throw toAuthError(error ?? { code: 'otp_expired' });
      const upd = await db.auth.updateUser({ password: newPassword });
      if (upd.error) throw toAuthError(upd.error);
      return toUser(data.user);
    },

    async signOut() {
      await db.auth.signOut();
    },

    async deleteAccount() {
      const { error } = await db.functions.invoke('delete-account', { method: 'POST' });
      if (error) throw new AuthError('unknown', 'Kontot kunde inte raderas. Försök igen eller kontakta supporten.');
      // The server session is gone; clear the local one.
      await db.auth.signOut({ scope: 'local' });
    },
  };
}
