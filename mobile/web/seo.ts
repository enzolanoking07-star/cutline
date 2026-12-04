/**
 * Search-engine pages for the website (Vercel functions in mobile/api).
 * Pure functions: data in, HTML/XML out. Everything user-written is escaped.
 */

export interface SeoService {
  name: string;
  duration_minutes: number;
  price_minor: number;
  is_active: boolean;
  sort_order: number;
}

export interface SeoBarber {
  id: string;
  display_name: string;
  bio: string;
  area: string;
  city: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  avatar_url: string | null;
  cover_url: string | null;
  rating_average: number | string;
  rating_count: number;
  specialties: string[];
  updated_at: string;
  barber_services?: SeoService[];
}

export interface SeoReview {
  author_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export const escapeHtml = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** JSON for a <script type="application/ld+json"> block: cannot close the script tag. */
export const jsonLd = (data: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

/** "Södermalm" → "sodermalm", "Gamla stan" → "gamla-stan". */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function siteOrigin(raw: string | undefined, fallback = ''): string {
  for (const v of [raw, fallback]) {
    try {
      const u = new URL((v ?? '').trim());
      if (u.protocol === 'https:' || u.hostname === '127.0.0.1' || u.hostname === 'localhost') return u.origin;
    } catch {
      /* try the next */
    }
  }
  return '';
}

/** Stored image paths ("avatars/<user>/x.jpg") become public Storage URLs; full URLs pass through. */
export function imageUrl(value: string | null | undefined, supabaseUrl: string): string {
  if (!value) return '';
  if (/^https:\/\//.test(value)) return value;
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${value.split('/').map(encodeURIComponent).join('/')}`;
}

export const kr = (minor: number) => `${Math.round(minor / 100).toLocaleString('sv-SE')} kr`;
const rating = (b: SeoBarber) => Number(b.rating_average) || 0;
const ratingText = (b: SeoBarber) =>
  b.rating_count > 0 ? `${rating(b).toFixed(1).replace('.', ',')} av 5 (${b.rating_count} ${b.rating_count === 1 ? 'recension' : 'recensioner'})` : '';

export function activeServices(b: SeoBarber): SeoService[] {
  return (b.barber_services ?? []).filter((s) => s.is_active).sort((a, c) => a.sort_order - c.sort_order || a.price_minor - c.price_minor);
}

export function fromPrice(b: SeoBarber): number | null {
  const prices = activeServices(b).map((s) => s.price_minor);
  return prices.length ? Math.min(...prices) : null;
}

/** Replaces the parts of the app's index.html between <!--name:start--> and <!--name:end-->. */
export function fillTemplate(template: string, parts: Record<string, string>): string {
  let html = template;
  for (const [name, value] of Object.entries(parts)) {
    const start = `<!--${name}:start-->`;
    const end = `<!--${name}:end-->`;
    const i = html.indexOf(start);
    const j = html.indexOf(end);
    if (i < 0 || j < i) throw new Error(`template has no ${name} block`);
    html = html.slice(0, i + start.length) + value + html.slice(j);
  }
  return html;
}

export function headTags(t: { title: string; description: string; url: string; image: string; noindex?: boolean; extra?: string }): string {
  const e = escapeHtml;
  return [
    `<title>${e(t.title)}</title>`,
    `<meta name="description" content="${e(t.description)}" />`,
    t.noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${e(t.url)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Cutline" />',
    '<meta property="og:locale" content="sv_SE" />',
    `<meta property="og:title" content="${e(t.title)}" />`,
    `<meta property="og:description" content="${e(t.description)}" />`,
    `<meta property="og:url" content="${e(t.url)}" />`,
    `<meta property="og:image" content="${e(t.image)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    t.extra ?? '',
  ].join('\n    ');
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function barberDescription(b: SeoBarber): string {
  const parts = [`${b.display_name} är frisör i ${b.area}, ${b.city}.`];
  const from = fromPrice(b);
  if (from !== null) parts.push(`Klippning från ${kr(from)}.`);
  if (b.rating_count > 0) parts.push(`Betyg ${ratingText(b)}.`);
  parts.push('Se lediga tider och boka direkt på Cutline.');
  return clip(parts.join(' '), 300);
}

export function barberStructuredData(b: SeoBarber, site: string, supabaseUrl: string, reviews: SeoReview[]) {
  const services = activeServices(b);
  const prices = services.map((s) => s.price_minor);
  const image = imageUrl(b.cover_url || b.avatar_url, supabaseUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'HairSalon',
    '@id': `${site}/barber/${b.id}`,
    name: b.display_name,
    url: `${site}/barber/${b.id}`,
    ...(image && { image }),
    ...(b.bio && { description: clip(b.bio, 500) }),
    address: {
      '@type': 'PostalAddress',
      ...(b.address && { streetAddress: b.address }),
      addressLocality: b.city,
      ...(b.area && { addressRegion: b.area }),
      addressCountry: 'SE',
    },
    ...(b.latitude !== null && b.longitude !== null && { geo: { '@type': 'GeoCoordinates', latitude: b.latitude, longitude: b.longitude } }),
    ...(prices.length && { priceRange: `${kr(Math.min(...prices))}–${kr(Math.max(...prices))}` }),
    ...(b.rating_count > 0 && {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: rating(b).toFixed(1), reviewCount: b.rating_count, bestRating: 5, worstRating: 1 },
    }),
    ...(reviews.length && {
      review: reviews.map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.author_name || 'Kund' },
        datePublished: r.created_at.slice(0, 10),
        reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
        ...(r.comment && { reviewBody: clip(r.comment, 500) }),
      })),
    }),
    ...(services.length && {
      makesOffer: services.map((s) => ({
        '@type': 'Offer',
        itemOffered: { '@type': 'Service', name: s.name },
        price: (s.price_minor / 100).toFixed(0),
        priceCurrency: 'SEK',
      })),
    }),
  };
}

const stars = (n: number) => '★'.repeat(Math.max(0, Math.min(5, Math.round(n)))) + '☆'.repeat(5 - Math.max(0, Math.min(5, Math.round(n))));

/** The barber's page: the app's index.html with the profile in the head and as readable content. */
export function renderBarberPage(template: string, b: SeoBarber, reviews: SeoReview[], site: string, supabaseUrl: string): string {
  const e = escapeHtml;
  const url = `${site}/barber/${b.id}`;
  const areaSlug = slugify(b.area);
  const title = `${b.display_name} – frisör i ${b.area || b.city} | Cutline`;
  const image = imageUrl(b.cover_url || b.avatar_url, supabaseUrl) || `${site}/og-image.png`;
  const services = activeServices(b);
  const from = fromPrice(b);
  const shown = reviews.filter((r) => r.comment.trim()).slice(0, 5);
  const crumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Frisörer', item: `${site}/frisor` },
      ...(areaSlug ? [{ '@type': 'ListItem', position: 2, name: b.area, item: `${site}/frisor/${areaSlug}` }] : []),
      { '@type': 'ListItem', position: areaSlug ? 3 : 2, name: b.display_name, item: url },
    ],
  };
  const head = headTags({
    title,
    description: barberDescription(b),
    url,
    image,
    extra: jsonLd(barberStructuredData(b, site, supabaseUrl, reviews.slice(0, 5))) + jsonLd(crumbs),
  });
  const avatar = imageUrl(b.avatar_url, supabaseUrl);
  const body = `<main class="boot page">
        <p class="crumb"><a href="/frisor">Frisörer</a>${areaSlug ? ` › <a href="/frisor/${e(areaSlug)}">${e(b.area)}</a>` : ''}</p>
        ${avatar ? `<img class="avatar" src="${e(avatar)}" alt="${e(b.display_name)}" />` : ''}
        <h1>${e(b.display_name)}</h1>
        <p>Frisör i ${e([b.area, b.city].filter(Boolean).join(', '))}${b.rating_count > 0 ? ` · ${e(ratingText(b))}` : ''}${from !== null ? ` · från ${e(kr(from))}` : ''}</p>
        ${b.specialties.length ? `<p>${e(b.specialties.join(' · '))}</p>` : ''}
        ${b.bio ? `<p>${e(b.bio)}</p>` : ''}
        ${services.length ? `<h2>Tjänster och priser</h2><ul>${services.map((s) => `<li>${e(s.name)} – ${s.duration_minutes} min – ${e(kr(s.price_minor))}</li>`).join('')}</ul>` : ''}
        ${shown.length ? `<h2>Recensioner</h2><ul>${shown.map((r) => `<li><span aria-label="${r.rating} av 5">${stars(r.rating)}</span> ${e(r.comment)} – ${e(r.author_name || 'Kund')}</li>`).join('')}</ul>` : ''}
        <p><a href="/barber/${e(b.id)}">Se lediga tider och boka</a></p>
      </main>`;
  return fillTemplate(template, { seo: `\n    ${head}\n    `, boot: `\n      ${body}\n      ` });
}

/** A missing or hidden barber: the app shows its own "not found", search engines are told not to index. */
export function renderNotFound(template: string, site: string): string {
  return fillTemplate(template, {
    seo: `\n    ${headTags({ title: 'Frisören finns inte | Cutline', description: 'Profilen finns inte längre på Cutline.', url: `${site}/`, image: `${site}/og-image.png`, noindex: true })}\n    `,
  });
}

export interface AreaSummary {
  slug: string;
  name: string;
  city: string;
  barbers: SeoBarber[];
}

/** Groups barbers by area, largest areas first. */
export function groupByArea(barbers: SeoBarber[]): AreaSummary[] {
  const map = new Map<string, AreaSummary>();
  for (const b of barbers) {
    const slug = slugify(b.area);
    if (!slug) continue;
    const a = map.get(slug) ?? { slug, name: b.area, city: b.city, barbers: [] };
    a.barbers.push(b);
    map.set(slug, a);
  }
  for (const a of map.values()) a.barbers.sort((x, y) => rating(y) - rating(x) || y.rating_count - x.rating_count);
  return [...map.values()].sort((x, y) => y.barbers.length - x.barbers.length || x.name.localeCompare(y.name, 'sv'));
}

const PAGE_STYLE = `
  :root { color-scheme: dark; }
  body { margin: 0; background: #0A0A0B; color: #E4E4E7; font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; }
  a { color: #E8D5B0; }
  h1 { color: #fff; font-size: 30px; line-height: 1.2; margin: 24px 0 8px; }
  .lead { color: #A1A1AA; margin: 0 0 24px; }
  .home { display: inline-flex; align-items: center; gap: 10px; color: #fff; text-decoration: none; font-weight: 600; letter-spacing: 2px; }
  .home img { width: 32px; height: 32px; border-radius: 8px; }
  ul.cards { list-style: none; padding: 0; display: grid; gap: 12px; }
  ul.cards a { display: flex; gap: 14px; align-items: center; padding: 14px; border: 1px solid #2A2A2E; border-radius: 14px; background: #141416; color: #fff; text-decoration: none; }
  ul.cards img { width: 56px; height: 56px; border-radius: 12px; object-fit: cover; background: #26262A; }
  .meta { color: #A1A1AA; font-size: 14px; }
  .cta { display: inline-block; margin-top: 16px; background: #fff; color: #0A0A0B; padding: 12px 22px; border-radius: 999px; font-weight: 600; text-decoration: none; }`;

function standalonePage(o: { title: string; description: string; url: string; site: string; body: string; ld: unknown[] }): string {
  return `<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#0A0A0B" />
<link rel="icon" href="/favicon.ico" />
${headTags({ title: o.title, description: o.description, url: o.url, image: `${o.site}/og-image.png`, extra: o.ld.map(jsonLd).join('') })}
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<a class="home" href="/"><img src="/icon-192.png" alt="" />CUTLINE</a>
${o.body}
</main>
</body>
</html>
`;
}

function barberCard(b: SeoBarber, supabaseUrl: string): string {
  const e = escapeHtml;
  const from = fromPrice(b);
  const img = imageUrl(b.avatar_url || b.cover_url, supabaseUrl);
  const meta = [b.rating_count > 0 ? `★ ${rating(b).toFixed(1).replace('.', ',')} (${b.rating_count})` : 'Ny på Cutline', from !== null ? `från ${kr(from)}` : '', b.specialties.slice(0, 2).join(' · ')]
    .filter(Boolean)
    .join(' · ');
  return `<li><a href="/barber/${e(b.id)}">${img ? `<img src="${e(img)}" alt="" loading="lazy" />` : '<img alt="" />'}<span><strong>${e(b.display_name)}</strong><br /><span class="meta">${e(meta)}</span></span></a></li>`;
}

export function renderAreaPage(area: AreaSummary, site: string, supabaseUrl: string): string {
  const e = escapeHtml;
  const n = area.barbers.length;
  const prices = area.barbers.map(fromPrice).filter((p): p is number => p !== null);
  const url = `${site}/frisor/${area.slug}`;
  const title = `Frisör ${area.name} – ${n} ${n === 1 ? 'frisör' : 'frisörer'} att boka | Cutline`;
  const description = clip(
    `Jämför ${n} ${n === 1 ? 'frisör' : 'frisörer'} i ${area.name}, ${area.city}${prices.length ? `. Klippning från ${kr(Math.min(...prices))}` : ''}. Se betyg från riktiga bokningar och boka direkt på Cutline.`,
    300,
  );
  const list = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Frisörer i ${area.name}`,
    itemListElement: area.barbers.map((b, i) => ({ '@type': 'ListItem', position: i + 1, url: `${site}/barber/${b.id}`, name: b.display_name })),
  };
  const body = `<p class="meta"><a href="/frisor">Alla områden</a></p>
<h1>Frisörer i ${e(area.name)}</h1>
<p class="lead">${e(description)}</p>
<ul class="cards">${area.barbers.map((b) => barberCard(b, supabaseUrl)).join('')}</ul>
<a class="cta" href="/explore">Sök bland alla frisörer</a>`;
  return standalonePage({ title, description, url, site, body, ld: [list] });
}

export function renderAreaIndex(areas: AreaSummary[], site: string): string {
  const e = escapeHtml;
  const total = areas.reduce((s, a) => s + a.barbers.length, 0);
  const description = `Hitta frisör nära dig: ${total} ${total === 1 ? 'frisör' : 'frisörer'} i ${areas.length} ${areas.length === 1 ? 'område' : 'områden'}. Jämför priser och betyg och boka direkt på Cutline.`;
  const body = `<h1>Frisörer per område</h1>
<p class="lead">${e(description)}</p>
<ul class="cards">${areas.map((a) => `<li><a href="/frisor/${e(a.slug)}"><span><strong>${e(a.name)}</strong><br /><span class="meta">${a.barbers.length} ${a.barbers.length === 1 ? 'frisör' : 'frisörer'} · ${e(a.city)}</span></span></a></li>`).join('')}</ul>
<a class="cta" href="/explore">Öppna Cutline</a>`;
  return standalonePage({ title: 'Hitta frisör nära dig – alla områden | Cutline', description, url: `${site}/frisor`, site, body, ld: [] });
}

export const STATIC_PATHS = ['/', '/explore', '/frisor', '/integritetspolicy', '/anvandarvillkor', '/frisorvillkor'];

export function sitemapXml(site: string, barbers: SeoBarber[]): string {
  const e = escapeHtml;
  const day = (iso: string) => iso.slice(0, 10);
  const areas = groupByArea(barbers);
  const rows = [
    ...STATIC_PATHS.map((p) => `  <url><loc>${e(site + p)}</loc></url>`),
    ...areas.map((a) => {
      const last = a.barbers.map((b) => b.updated_at).sort().at(-1) ?? '';
      return `  <url><loc>${e(`${site}/frisor/${a.slug}`)}</loc>${last ? `<lastmod>${day(last)}</lastmod>` : ''}</url>`;
    }),
    ...barbers.map((b) => `  <url><loc>${e(`${site}/barber/${b.id}`)}</loc><lastmod>${day(b.updated_at)}</lastmod></url>`),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}
