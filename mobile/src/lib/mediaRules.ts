import type { BarberImageKind } from '@/types/models';

/**
 * How each kind of image is prepared on the device before upload. Limits match
 * the Storage buckets (avatars 2 MB, portfolio 5 MB) with headroom.
 */
export type MediaKind = 'avatar' | 'cover' | 'portfolio';

export const MEDIA_RULES: Record<MediaKind, { bucket: 'avatars' | 'portfolio'; maxEdge: number; aspect: [number, number]; maxBytes: number }> = {
  avatar: { bucket: 'avatars', maxEdge: 640, aspect: [1, 1], maxBytes: 1.5 * 1024 * 1024 },
  cover: { bucket: 'portfolio', maxEdge: 1600, aspect: [16, 9], maxBytes: 4 * 1024 * 1024 },
  portfolio: { bucket: 'portfolio', maxEdge: 1440, aspect: [1, 1], maxBytes: 4 * 1024 * 1024 },
};

export const PORTFOLIO_LIMIT = 24;
export const CAPTION_MAX = 140;

export const bucketForBarberImage = (kind: BarberImageKind) => MEDIA_RULES[kind].bucket;

/** Scale (width, height) so the longest edge is at most maxEdge. Never upscales. */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!longest || longest <= maxEdge) return { width, height };
  const k = maxEdge / longest;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}

/** Storage object path inside a bucket: "<userId>/<prefix>-<time>-<random>.jpg". */
export function storagePath(userId: string, prefix: MediaKind, now = Date.now(), rand = Math.random()): string {
  const id = Math.floor(rand * 36 ** 6).toString(36).padStart(6, '0');
  return `${userId}/${prefix}-${now.toString(36)}-${id}.jpg`;
}

/**
 * Turns a stored image value into a displayable URL. Values are either full
 * https URLs (seed data) or Storage paths "<bucket>/<user>/<file>".
 */
export function resolveMediaUrl(value: string | null | undefined, supabaseUrl: string): string {
  if (!value) return '';
  if (/^https?:\/\//.test(value)) return value;
  if (!supabaseUrl) return '';
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${value.split('/').map(encodeURIComponent).join('/')}`;
}

/** The "<user>/<file>" part of a stored value, if it is a file in `bucket` owned by userId. */
export function ownStoragePath(value: string | null | undefined, bucket: string, userId: string): string | undefined {
  if (!value || !value.startsWith(`${bucket}/${userId}/`)) return undefined;
  return value.slice(bucket.length + 1);
}

/**
 * Centre crop to an aspect ratio. Used when the picker could not crop
 * (web has no crop UI); returns null when the image already fits (±1 %).
 */
export function centerCrop(width: number, height: number, [aw, ah]: [number, number]) {
  const target = aw / ah;
  const current = width / height;
  if (!width || !height || Math.abs(current - target) / target <= 0.01) return null;
  if (current > target) {
    const w = Math.round(height * target);
    return { originX: Math.floor((width - w) / 2), originY: 0, width: w, height };
  }
  const h = Math.round(width / target);
  return { originX: 0, originY: Math.floor((height - h) / 2), width, height: h };
}
