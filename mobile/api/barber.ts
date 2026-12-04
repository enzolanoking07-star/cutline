/** /barber/:id — the app page with the barber's profile pre-filled for search engines and link previews. */
import { renderBarberPage, renderNotFound, siteOrigin } from '../web/seo';
import { fetchBarber, fetchReviews, publicApi } from '../web/supabaseRest';
import { appTemplate, html } from './_template';

export async function GET(request: Request): Promise<Response> {
  const template = await appTemplate(request);
  const api = publicApi();
  if (!api) return html(template, 200, 'no-store'); // demo data: the app renders the page itself
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const site = siteOrigin(process.env.EXPO_PUBLIC_SITE_URL, new URL(request.url).origin);
  try {
    const barber = await fetchBarber(api, id);
    if (!barber) return html(renderNotFound(template, site), 404, 'public, s-maxage=60');
    const reviews = await fetchReviews(api, barber.id).catch(() => []);
    return html(renderBarberPage(template, barber, reviews, site, api.url));
  } catch (err) {
    console.error('barber page', err);
    return html(template, 200, 'no-store'); // the app still loads and fetches the profile itself
  }
}
