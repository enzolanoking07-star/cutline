/**
 * Read-only access to public data for the search-engine pages.
 * Uses the public anon key and the database's row-level security: only active
 * barbers, active services and visible reviews can be read. Never a service key.
 */
import { UUID_RE, type SeoBarber, type SeoReview } from './seo';

export interface PublicApi {
  url: string;
  key: string;
}

export function publicApi(env: Record<string, string | undefined> = process.env): PublicApi | null {
  const url = (env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
  const key = (env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  if (env.EXPO_PUBLIC_DATA_SOURCE !== 'supabase' || !/^https:\/\//.test(url) || !key) return null;
  return { url, key };
}

const BARBER_FIELDS =
  'id,display_name,bio,area,city,address,latitude,longitude,avatar_url,cover_url,rating_average,rating_count,specialties,updated_at,' +
  'barber_services(name,duration_minutes,price_minor,is_active,sort_order)';

async function get<T>(api: PublicApi, path: string): Promise<T> {
  const res = await fetch(`${api.url}/rest/v1/${path}`, {
    headers: { apikey: api.key, Authorization: `Bearer ${api.key}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Supabase answered ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchBarber(api: PublicApi, id: string): Promise<SeoBarber | null> {
  if (!UUID_RE.test(id)) return null;
  const rows = await get<SeoBarber[]>(api, `barbers?id=eq.${id}&status=eq.active&select=${BARBER_FIELDS}&limit=1`);
  return rows[0] ?? null;
}

export async function fetchReviews(api: PublicApi, barberId: string): Promise<SeoReview[]> {
  if (!UUID_RE.test(barberId)) return [];
  return get<SeoReview[]>(
    api,
    `reviews?barber_id=eq.${barberId}&is_hidden=eq.false&select=author_name,rating,comment,created_at&order=created_at.desc&limit=5`,
  );
}

/** Every active barber, for area pages and the sitemap (the sitemap limit is 50 000 addresses). */
export async function fetchActiveBarbers(api: PublicApi, limit = 5000): Promise<SeoBarber[]> {
  return get<SeoBarber[]>(api, `barbers?status=eq.active&select=${BARBER_FIELDS}&order=rating_count.desc&limit=${limit}`);
}
