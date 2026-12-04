/** /frisor and /frisor/:slug — barbers by area, as plain pages search engines can read. */
import { groupByArea, renderAreaIndex, renderAreaPage, siteOrigin } from '../web/seo';
import { fetchActiveBarbers, publicApi } from '../web/supabaseRest';
import { html } from './_template';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const api = publicApi();
  if (!api) return Response.redirect(new URL('/explore', url), 302);
  const site = siteOrigin(process.env.EXPO_PUBLIC_SITE_URL, url.origin);
  const slug = url.searchParams.get('slug') ?? '';
  try {
    const areas = groupByArea(await fetchActiveBarbers(api));
    if (!slug) return html(renderAreaIndex(areas, site));
    const area = areas.find((a) => a.slug === slug);
    if (!area) return Response.redirect(new URL('/frisor', url), 302);
    return html(renderAreaPage(area, site, api.url));
  } catch (err) {
    console.error('area page', err);
    return html('<!doctype html><meta charset="utf-8"><title>Cutline</title><p>Sidan kunde inte laddas. <a href="/explore">Öppna Cutline</a></p>', 503, 'no-store');
  }
}
