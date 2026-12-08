import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import { authConfig, isPublicPath } from './auth.config';

const { auth } = NextAuth(authConfig);

// The whole app sits behind a login (brief §13.1). API routes get 401 JSON; pages redirect to /login.
export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();
  if (req.auth?.user) {
    // Expose the path to server layouts (used for the mandatory-2FA redirect).
    const h = new Headers(req.headers);
    h.set('x-pathname', pathname);
    return NextResponse.next({ request: { headers: h } });
  }
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const url = new URL('/login', req.nextUrl.origin);
  if (pathname !== '/') url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
});

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/|robots.txt|manifest.webmanifest).*)'],
};
