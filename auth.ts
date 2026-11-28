import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { headers } from 'next/headers';
import { z } from 'zod';
import { authConfig } from './auth.config';
import { audit } from './lib/audit';
import { decrypt } from './lib/crypto';
import { prisma } from './lib/db';
import { burnVerify, verifyPassword } from './lib/auth/password';
import { verifyTotp } from './lib/auth/totp';
import { LOCKOUT_MINUTES, LOCKOUT_THRESHOLD, rateLimit } from './lib/rate-limit';

class InvalidLogin extends CredentialsSignin {
  code = 'invalid';
}
class LockedOut extends CredentialsSignin {
  code = 'locked';
}
class TotpRequired extends CredentialsSignin {
  code = 'totp_required';
}
class TotpInvalid extends CredentialsSignin {
  code = 'totp_invalid';
}
class RateLimited extends CredentialsSignin {
  code = 'rate_limited';
}

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(256),
  totp: z.string().optional(),
});

async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? null;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {}, totp: {} },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) throw new InvalidLogin();
        const { email, password, totp } = parsed.data;
        const ip = await clientIp();

        if (!rateLimit(`login:ip:${ip ?? 'unknown'}`, 30, 15 * 60_000).ok) {
          await audit({ actorLabel: email, action: 'auth.login.rate_limited', summary: `Login rate-limited for ${email}`, ip });
          throw new RateLimited();
        }

        const user = await prisma.user.findUnique({ where: { email } });
        if (!user || !user.active || !user.passwordHash) {
          await burnVerify(password);
          await audit({ actorLabel: email, action: 'auth.login.failed', summary: `Failed login for ${email} (unknown or inactive account)`, ip });
          throw new InvalidLogin();
        }

        if (user.lockedUntil && user.lockedUntil > new Date()) {
          await audit({ actorId: user.id, actorLabel: user.email, action: 'auth.login.locked', summary: `Login attempt while locked out`, ip });
          throw new LockedOut();
        }

        const ok = await verifyPassword(user.passwordHash, password);
        if (!ok) {
          const failed = user.failedLoginCount + 1;
          const lock = failed >= LOCKOUT_THRESHOLD;
          await prisma.user.update({
            where: { id: user.id },
            data: { failedLoginCount: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null },
          });
          await audit({
            actorId: user.id,
            actorLabel: user.email,
            action: lock ? 'auth.lockout' : 'auth.login.failed',
            summary: lock ? `Account locked for ${LOCKOUT_MINUTES} minutes after ${LOCKOUT_THRESHOLD} failed attempts` : `Failed login (${failed}/${LOCKOUT_THRESHOLD})`,
            ip,
          });
          throw lock ? new LockedOut() : new InvalidLogin();
        }

        if (user.totpEnabled && user.totpSecretEnc) {
          if (!totp) throw new TotpRequired();
          if (!verifyTotp(decrypt(user.totpSecretEnc), totp, user.email)) {
            await audit({ actorId: user.id, actorLabel: user.email, action: 'auth.login.totp_failed', summary: 'Incorrect authenticator code', ip });
            throw new TotpInvalid();
          }
        }

        await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
        await audit({ actorId: user.id, actorLabel: user.email, action: 'auth.login', summary: 'Signed in', ip });
        return { id: user.id, email: user.email, name: user.name, role: user.role, sessionVersion: user.sessionVersion, totpEnabled: user.totpEnabled };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role;
        token.sv = user.sessionVersion ?? 0;
        token.totpEnabled = user.totpEnabled ?? false;
        return token;
      }
      // Every server-side session read re-checks the account: deactivated users, role changes and
      // "sign out of all devices" (sessionVersion bump) take effect immediately.
      if (!token.sub) return null;
      const u = await prisma.user.findUnique({ where: { id: token.sub }, select: { active: true, role: true, sessionVersion: true, totpEnabled: true, name: true } });
      if (!u || !u.active || u.sessionVersion !== token.sv) return null;
      token.role = u.role;
      token.name = u.name;
      token.totpEnabled = u.totpEnabled;
      return token;
    },
  },
  events: {
    async signOut(message) {
      const token = 'token' in message ? message.token : null;
      if (token?.sub) await audit({ actorId: token.sub, actorLabel: token.email ?? token.sub, action: 'auth.logout', summary: 'Signed out' });
    },
  },
});
