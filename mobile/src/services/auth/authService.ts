import type { UserRole } from '@/types/models';

export interface AuthUser {
  id: string;
  email: string;
}

export type SignUpRole = Extract<UserRole, 'customer' | 'barber'>;

export interface SignUpInput {
  email: string;
  password: string;
  fullName: string;
  role: SignUpRole;
}

export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_not_verified'
  | 'email_taken'
  | 'invalid_code'
  | 'weak_password'
  | 'rate_limited'
  | 'network'
  | 'unknown';

/** Auth errors carry a user-safe message. */
export class AuthError extends Error {
  constructor(
    public code: AuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

/**
 * Authentication contract. Email + password with 6-digit email codes for
 * verification and password reset (no deep links needed, works in Expo Go).
 * BankID (Phase 11) will be added as another sign-in method on the same session.
 */
export interface AuthService {
  /** The persisted session's user, if any. */
  getUser(): Promise<AuthUser | null>;
  /** Subscribe to sign-in / sign-out. Returns an unsubscribe function. */
  onChange(listener: (user: AuthUser | null) => void): () => void;

  signIn(email: string, password: string): Promise<AuthUser>;
  /** Returns the user when signed in immediately, or null when an email code must be entered first. */
  signUp(input: SignUpInput): Promise<AuthUser | null>;
  verifyEmail(email: string, code: string): Promise<AuthUser>;
  resendVerification(email: string): Promise<void>;

  requestPasswordReset(email: string): Promise<void>;
  resetPassword(email: string, code: string, newPassword: string): Promise<AuthUser>;

  signOut(): Promise<void>;
  /** Permanently deletes the signed-in user's account (server-side). */
  deleteAccount(): Promise<void>;

  /** Shown on the verification screens in demo mode only. */
  readonly demoCode?: string;
}
