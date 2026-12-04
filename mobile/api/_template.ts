/** The app's built index.html, fetched once per function instance. */
let cached: Promise<string> | null = null;

export function appTemplate(request: Request): Promise<string> {
  cached ??= fetch(new URL('/', request.url), { headers: { Accept: 'text/html' } })
    .then((res) => {
      if (!res.ok) throw new Error(`index.html answered ${res.status}`);
      return res.text();
    })
    .catch((err) => {
      cached = null;
      throw err;
    });
  return cached;
}

export const html = (body: string, status = 200, cache = 'public, s-maxage=300, stale-while-revalidate=86400') =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache } });
