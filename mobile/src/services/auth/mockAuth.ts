import { DEMO_PASSWORD } from '@/data/mockData';
import type { Profile } from '@/types/models';
import { mockProfiles, mockSession } from '../mock/session';
import { AuthError, AuthService, AuthUser } from './authService';

/**
 * Demo-mode authentication. Accounts live in memory only (reset on restart).
 * Passwords are kept in plain memory here because this never leaves the device and
 * holds no real accounts; the real implementation is Supabase Auth.
 */
const DEMO_CODE = '123456';
const passwords = new Map<string, string>(); // email -> password
const unverified = new Set<string>();
const listeners = new Set<(u: AuthUser | null) => void>();

for (const p of mockProfiles.values()) passwords.set(p.email.toLowerCase(), DEMO_PASSWORD);

const delay = (ms = 350) => new Promise((r) => setTimeout(r, ms));
const byEmail = (email: string) => [...mockProfiles.values()].find((p) => p.email.toLowerCase() === email.toLowerCase());
const toUser = (p: Profile): AuthUser => ({ id: p.id, email: p.email });

function setSession(p: Profile | null) {
  mockSession.set(p?.id ?? null);
  const u = p ? toUser(p) : null;
  listeners.forEach((l) => l(u));
  return u;
}

let seq = 0;

export const mockAuth: AuthService = {
  demoCode: DEMO_CODE,

  async getUser() {
    const id = mockSession.userId;
    const p = id ? mockProfiles.get(id) : undefined;
    return p ? toUser(p) : null;
  },

  onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  async signIn(email, password) {
    await delay();
    const p = byEmail(email.trim());
    if (!p || passwords.get(p.email.toLowerCase()) !== password) {
      throw new AuthError('invalid_credentials', 'Fel e-post eller lösenord.');
    }
    if (unverified.has(p.email.toLowerCase())) throw new AuthError('email_not_verified', 'Verifiera din e-post först.');
    return setSession(p)!;
  },

  async signUp({ email, password, fullName, role }) {
    await delay();
    const key = email.trim().toLowerCase();
    if (byEmail(key)) throw new AuthError('email_taken', 'Det finns redan ett konto med den här e-posten.');
    const id = `u0000000-0000-4000-8000-${(++seq).toString().padStart(12, '0')}`;
    mockProfiles.set(id, { id, role, fullName: fullName.trim(), email: key, createdAt: new Date().toISOString() });
    passwords.set(key, password);
    unverified.add(key);
    return null; // verification code required, like Supabase with email confirmation on
  },

  async verifyEmail(email, code) {
    await delay();
    const p = byEmail(email.trim());
    if (!p || code.trim() !== DEMO_CODE) throw new AuthError('invalid_code', 'Koden är inte giltig. Kontrollera mejlet och försök igen.');
    unverified.delete(p.email.toLowerCase());
    return setSession(p)!;
  },

  async resendVerification() {
    await delay(200);
  },

  async requestPasswordReset() {
    // Always succeeds so the response does not reveal whether an account exists.
    await delay();
  },

  async resetPassword(email, code, newPassword) {
    await delay();
    const p = byEmail(email.trim());
    if (!p || code.trim() !== DEMO_CODE) throw new AuthError('invalid_code', 'Koden är inte giltig. Kontrollera mejlet och försök igen.');
    passwords.set(p.email.toLowerCase(), newPassword);
    unverified.delete(p.email.toLowerCase());
    return setSession(p)!;
  },

  async signOut() {
    setSession(null);
  },

  async deleteAccount() {
    await delay();
    const id = mockSession.requireUser().id;
    const p = mockProfiles.get(id);
    if (p) passwords.delete(p.email.toLowerCase());
    mockProfiles.delete(id);
    setSession(null);
  },
};
