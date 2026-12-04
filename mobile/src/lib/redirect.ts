/**
 * Only allow in-app paths as post-sign-in redirects. Rejects absolute URLs,
 * protocol-relative URLs ("//evil.com") and backslash tricks, so a crafted link
 * cannot send a user somewhere else after they sign in.
 */
export function safeRedirect(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 200) return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('://')) return undefined;
  if (/[\u0000-\u001f]/.test(value)) return undefined;
  return value;
}
