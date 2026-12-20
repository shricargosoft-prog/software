// Runs before every page: no login cookie -> go to /login.
// (The backend still checks the session on every API call; this only avoids a flash of the page.)
import { NextResponse } from 'next/server';

// Website pages anyone can open
const PUBLIC_PATHS = ['/', '/start', '/login', '/forgot-password'];
const PUBLIC_PREFIXES = ['/track/', '/login/'];

export function proxy(request) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (request.cookies.has('sec_session')) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip API calls, Next.js files, icons, the PWA manifest and any file with an extension
  matcher: ['/((?!api|_next/static|_next/image|pwa-icon|icon|apple-icon|manifest.webmanifest|models|.*\\..*).*)'],
};
