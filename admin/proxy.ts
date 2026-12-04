import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseEnv } from '@/lib/env';

/**
 * Refreshes the Supabase session cookie and sends signed-out visitors to /login.
 * This is only a convenience gate: every page re-checks admin rights on the server
 * (lib/dal.ts) and every admin query/action is authorised again in the database.
 */
export async function proxy(request: NextRequest) {
  const env = supabaseEnv();
  const isLogin = request.nextUrl.pathname === '/login';
  if (!env) return isLogin ? NextResponse.next() : NextResponse.redirect(new URL('/login', request.url));

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims?.sub;
  if (!signedIn && !isLogin) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
