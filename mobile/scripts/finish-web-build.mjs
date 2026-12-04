// Runs after `expo export --platform web`: turns the exported app into a website.
//  - fills in the site address in index.html (canonical link, share image)
//  - publishes the legal texts in docs/legal as plain HTML pages
//  - writes robots.txt (sitemap.xml and the barber/area pages are Vercel functions in api/)
// Usage: node scripts/finish-web-build.mjs [distDir]
// The site address comes from EXPO_PUBLIC_SITE_URL, or on Vercel from the production domain.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const here = dirname(fileURLToPath(import.meta.url));
const dist = process.argv[2] ?? join(here, '..', 'dist');
const legalDir = join(here, '..', '..', 'docs', 'legal');

/** @param {Record<string, string | undefined>} env */
export function siteUrl(env = process.env) {
  const raw = (env.EXPO_PUBLIC_SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).trim();
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.origin : '';
  } catch {
    return '';
  }
}

export const LEGAL_PAGES = [
  { file: 'integritetspolicy.md', slug: 'integritetspolicy' },
  { file: 'anvandarvillkor.md', slug: 'anvandarvillkor' },
  { file: 'frisorvillkor.md', slug: 'frisorvillkor' },
];

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Markdown of one legal text to a standalone, styled page. Links between the texts point to the pages. */
export function legalPage(markdown) {
  let body = marked.parse(markdown, { async: false });
  for (const p of LEGAL_PAGES) body = body.replaceAll(`href="${p.file}"`, `href="/${p.slug}"`);
  const title = (markdown.match(/^#\s+(.+)$/m)?.[1] ?? 'Cutline').trim();
  return `<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<meta name="theme-color" content="#0A0A0B" />
<link rel="icon" href="/favicon.ico" />
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #0A0A0B; color: #E4E4E7; font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; }
  a { color: #E8D5B0; }
  h1 { color: #fff; font-size: 30px; line-height: 1.2; margin: 24px 0 8px; }
  h2 { color: #fff; font-size: 21px; margin: 36px 0 8px; }
  h3 { color: #fff; font-size: 17px; margin: 24px 0 6px; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 15px; display: block; overflow-x: auto; }
  th, td { border: 1px solid #2A2A2E; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #141416; color: #fff; }
  code { background: #1C1C1F; padding: 1px 5px; border-radius: 4px; }
  .home { display: inline-flex; align-items: center; gap: 10px; color: #fff; text-decoration: none; font-weight: 600; letter-spacing: 2px; }
  .home img { width: 32px; height: 32px; border-radius: 8px; }
</style>
</head>
<body>
<main>
<a class="home" href="/"><img src="/icon-192.png" alt="" />CUTLINE</a>
${body}
</main>
</body>
</html>
`;
}

export function robotsTxt(site) {
  return `User-agent: *\nAllow: /\n${site ? `Sitemap: ${site}/sitemap.xml\n` : ''}`;
}

/** The search-engine functions (api/) fill in these blocks of index.html. */
export const TEMPLATE_BLOCKS = ['seo', 'boot'];

export function missingBlocks(html) {
  return TEMPLATE_BLOCKS.filter((b) => !html.includes(`<!--${b}:start-->`) || !html.includes(`<!--${b}:end-->`));
}

function main() {
  const indexPath = join(dist, 'index.html');
  if (!existsSync(indexPath)) throw new Error(`No ${indexPath}: run expo export first.`);
  const site = siteUrl();
  const index = readFileSync(indexPath, 'utf8');
  const missing = missingBlocks(index);
  if (missing.length) throw new Error(`index.html lost its ${missing.join(' and ')} block markers; the search pages need them.`);
  writeFileSync(indexPath, index.replaceAll('__SITE_URL__', site));

  let placeholders = 0;
  for (const p of LEGAL_PAGES) {
    const src = join(legalDir, p.file);
    if (!existsSync(src)) {
      console.warn(`warning: ${src} not found, /${p.slug} is not published`);
      continue;
    }
    const md = readFileSync(src, 'utf8');
    placeholders += (md.match(/\[[A-ZÅÄÖ][A-ZÅÄÖ .,/-]{2,}[^\]]*\]/g) ?? []).length;
    writeFileSync(join(dist, `${p.slug}.html`), legalPage(md));
  }
  if (placeholders) console.warn(`warning: the legal texts still have ${placeholders} [PLACEHOLDERS] to fill in (docs/legal).`);

  writeFileSync(join(dist, 'robots.txt'), robotsTxt(site));
  if (!site) console.warn('warning: no site address (EXPO_PUBLIC_SITE_URL): links in the sitemap and share previews use the request address.');
  console.log(`web build finished${site ? ` for ${site}` : ''}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
