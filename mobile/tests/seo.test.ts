import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  barberStructuredData,
  escapeHtml,
  fillTemplate,
  groupByArea,
  imageUrl,
  jsonLd,
  renderAreaIndex,
  renderAreaPage,
  renderBarberPage,
  renderNotFound,
  siteOrigin,
  sitemapXml,
  slugify,
  type SeoBarber,
} from '../web/seo';
import { publicApi } from '../web/supabaseRest';

const SITE = 'https://cutline.se';
const SB = 'https://abc.supabase.co';
const template = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

const barber = (over: Partial<SeoBarber> = {}): SeoBarber => ({
  id: '11111111-1111-4111-8111-111111111111',
  display_name: 'Adam Lindqvist',
  bio: 'Skarpa fades & klassiska klipp.',
  area: 'Södermalm',
  city: 'Stockholm',
  address: 'Götgatan 1',
  latitude: 59.31,
  longitude: 18.07,
  avatar_url: 'avatars/u1/a.jpg',
  cover_url: null,
  rating_average: '4.83',
  rating_count: 12,
  specialties: ['Fade', 'Skägg'],
  updated_at: '2026-11-30T10:00:00Z',
  barber_services: [
    { name: 'Skägg', duration_minutes: 20, price_minor: 25000, is_active: true, sort_order: 2 },
    { name: 'Klippning', duration_minutes: 45, price_minor: 39900, is_active: true, sort_order: 1 },
    { name: 'Gammal', duration_minutes: 30, price_minor: 100, is_active: false, sort_order: 0 },
  ],
  ...over,
});

test('slugify handles Swedish letters and spaces', () => {
  assert.equal(slugify('Södermalm'), 'sodermalm');
  assert.equal(slugify('Gamla stan'), 'gamla-stan');
  assert.equal(slugify(' Årsta/Älvsjö '), 'arsta-alvsjo');
  assert.equal(slugify('!!'), '');
});

test('escaping keeps user text out of the markup', () => {
  assert.equal(escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  const ld = jsonLd({ name: '</script><script>alert(1)</script>' });
  assert.equal(ld.match(/<\/script>/g)?.length, 1);
});

test('siteOrigin accepts https only and falls back', () => {
  assert.equal(siteOrigin('https://cutline.se/'), SITE);
  assert.equal(siteOrigin('http://evil.example', 'https://x.vercel.app/a'), 'https://x.vercel.app');
  assert.equal(siteOrigin(undefined, 'nope'), '');
});

test('image paths become public storage addresses', () => {
  assert.equal(imageUrl('avatars/u 1/a.jpg', SB + '/'), `${SB}/storage/v1/object/public/avatars/u%201/a.jpg`);
  assert.equal(imageUrl('https://img.example/a.jpg', SB), 'https://img.example/a.jpg');
  assert.equal(imageUrl(null, SB), '');
});

test('structured data describes the salon, prices and rating', () => {
  const d = barberStructuredData(barber(), SITE, SB, []) as Record<string, any>;
  assert.equal(d['@type'], 'HairSalon');
  assert.equal(d.url, `${SITE}/barber/${barber().id}`);
  assert.equal(d.address.addressCountry, 'SE');
  assert.equal(d.priceRange, '250 kr–399 kr');
  assert.equal(d.aggregateRating.ratingValue, '4.8');
  assert.equal(d.makesOffer.length, 2);
  assert.equal(d.review, undefined);
  const none = barberStructuredData(barber({ rating_count: 0, barber_services: [], latitude: null }), SITE, SB, []) as Record<string, any>;
  assert.equal(none.aggregateRating, undefined);
  assert.equal(none.priceRange, undefined);
  assert.equal(none.geo, undefined);
});

test('the barber page fills the head and the readable content', () => {
  const html = renderBarberPage(
    template,
    barber({ display_name: 'Adam <b>' }),
    [{ author_name: 'Sara', rating: 5, comment: 'Bästa fadet <3', created_at: '2026-11-01T00:00:00Z' }],
    SITE,
    SB,
  );
  assert.match(html, /<title>Adam &lt;b&gt; – frisör i Södermalm \| Cutline<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/cutline.se\/barber\/11111111-/);
  assert.match(html, /"@type":"HairSalon"/);
  assert.match(html, /"@type":"BreadcrumbList"/);
  assert.match(html, /<h1>Adam &lt;b&gt;<\/h1>/);
  assert.match(html, /Klippning – 45 min – 399 kr/);
  assert.doesNotMatch(html, /Gammal/);
  assert.match(html, /Bästa fadet &lt;3/);
  assert.match(html, /href="\/frisor\/sodermalm"/);
  assert.doesNotMatch(html, /<b>/);
  // Only one title and the app's script tags stay.
  assert.equal(html.match(/<title>/g)?.length, 1);
  assert.match(html, /<div id="root">/);
  assert.match(html, /apple-touch-icon/);
});

test('a missing barber is not indexed', () => {
  const html = renderNotFound(template, SITE);
  assert.match(html, /<meta name="robots" content="noindex" \/>/);
  assert.doesNotMatch(html, /rel="canonical"/);
});

test('fillTemplate refuses a template without markers', () => {
  assert.throws(() => fillTemplate('<html></html>', { seo: 'x' }), /no seo block/);
});

test('areas group, sort and render', () => {
  const list = [
    barber(),
    barber({ id: '22222222-2222-4222-8222-222222222222', display_name: 'Bea', rating_average: 4.9, rating_count: 3 }),
    barber({ id: '33333333-3333-4333-8333-333333333333', display_name: 'Cem', area: 'Gamla stan' }),
    barber({ id: '44444444-4444-4444-8444-444444444444', area: '' }),
  ];
  const areas = groupByArea(list);
  assert.deepEqual(areas.map((a) => [a.slug, a.barbers.length]), [['sodermalm', 2], ['gamla-stan', 1]]);
  assert.equal(areas[0].barbers[0].display_name, 'Bea');
  const page = renderAreaPage(areas[0], SITE, SB);
  assert.match(page, /<h1>Frisörer i Södermalm<\/h1>/);
  assert.match(page, /"@type":"ItemList"/);
  assert.match(page, /från 250 kr/);
  assert.match(page, /<link rel="canonical" href="https:\/\/cutline.se\/frisor\/sodermalm" \/>/);
  const index = renderAreaIndex(areas, SITE);
  assert.match(index, /href="\/frisor\/gamla-stan"/);
  assert.match(index, /3 frisörer i 2 områden/);
});

test('the sitemap lists pages, areas and barbers', () => {
  const xml = sitemapXml(SITE, [barber(), barber({ id: '22222222-2222-4222-8222-222222222222', updated_at: '2026-12-01T00:00:00Z' })]);
  assert.match(xml, /<loc>https:\/\/cutline.se\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/cutline.se\/frisorvillkor<\/loc>/);
  assert.match(xml, /<loc>https:\/\/cutline.se\/frisor\/sodermalm<\/loc><lastmod>2026-12-01<\/lastmod>/);
  assert.match(xml, /<loc>https:\/\/cutline.se\/barber\/11111111-1111-4111-8111-111111111111<\/loc><lastmod>2026-11-30<\/lastmod>/);
});

test('public data needs the Supabase data source and an https address', () => {
  assert.equal(publicApi({}), null);
  assert.equal(publicApi({ EXPO_PUBLIC_DATA_SOURCE: 'mock', EXPO_PUBLIC_SUPABASE_URL: SB, EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k' }), null);
  assert.deepEqual(publicApi({ EXPO_PUBLIC_DATA_SOURCE: 'supabase', EXPO_PUBLIC_SUPABASE_URL: SB + '/', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k' }), { url: SB, key: 'k' });
});
