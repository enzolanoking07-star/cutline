/**
 * Refuses secret keys in the client bundle. Accepts the legacy anon JWT and the new
 * `sb_publishable_…` keys; rejects `sb_secret_…` and JWTs whose role is service_role.
 */
export function assertPublicKey(k: string): void {
  if (k.startsWith('sb_secret_')) throw new Error('A Supabase SECRET key was configured in the app. Use the publishable/anon key.');
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(globalThis.atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=')));
      if (payload.role === 'service_role') {
        throw new Error('The Supabase SERVICE ROLE key was configured in the app. Use the anon key.');
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes('Supabase')) throw e;
    }
  }
}
