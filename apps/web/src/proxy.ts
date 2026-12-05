import { AUTH_COOKIES } from '@club/shared';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Routes without a session to /login early. The real check is the API:
 * a stale marker only leads to one failed /me and a redirect from the client.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = request.cookies.has(AUTH_COOKIES.marker);

  if (pathname === '/login') {
    return hasSession ? NextResponse.redirect(new URL('/', request.url)) : NextResponse.next();
  }
  if (!hasSession) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api/|_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sw.js|robots.txt|offline.html).*)',
  ],
};
