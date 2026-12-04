/** /sitemap.xml — the fixed pages, every area and every active barber. */
import { siteOrigin, sitemapXml } from '../web/seo';
import { fetchActiveBarbers, publicApi } from '../web/supabaseRest';

export async function GET(request: Request): Promise<Response> {
  const site = siteOrigin(process.env.EXPO_PUBLIC_SITE_URL, new URL(request.url).origin);
  const api = publicApi();
  let barbers: Awaited<ReturnType<typeof fetchActiveBarbers>> = [];
  let cache = 'public, s-maxage=3600, stale-while-revalidate=86400';
  if (api) {
    try {
      barbers = await fetchActiveBarbers(api);
    } catch (err) {
      console.error('sitemap', err);
      cache = 'no-store';
    }
  }
  return new Response(sitemapXml(site, barbers), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': cache },
  });
}
