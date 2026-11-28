import type { NextAuthConfig } from 'next-auth';

/**
 * Edge-safe Auth.js config shared by middleware and the full server config.
 * No database access here — middleware only checks that a valid, unexpired session cookie exists;
 * the server-side `auth()` (auth.ts) re-validates the user against the database on every request.
 */

const idleHours = Number(process.env.SESSION_IDLE_HOURS ?? 8);

export const PUBLIC_PATHS = ['/login', '/forgot-password', '/reset-password', '/invite', '/api/health', '/api/webhooks/draftsmith', '/api/auth'];

export const isPublicPath = (pathname: string) => PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export const authConfig = {
  trustHost: true,
  pages: { signIn: '/login' },
  // Rolling session: expires after `idleHours` without activity, refreshed at most every 5 minutes.
  session: { strategy: 'jwt', maxAge: idleHours * 3600, updateAge: 5 * 60 },
  cookies: {
    sessionToken: {
      name: process.env.NODE_ENV === 'production' ? '__Secure-gm.session' : 'gm.session',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' },
    },
  },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      if (isPublicPath(request.nextUrl.pathname)) return true;
      return !!auth?.user;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.role = token.role as 'ADMIN' | 'MANAGEMENT' | 'SALES';
        session.user.totpEnabled = Boolean(token.totpEnabled);
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
