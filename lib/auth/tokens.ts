import type { AuthTokenType } from '@prisma/client';
import { prisma } from '../db';
import { randomToken, sha256 } from '../crypto';

export const TOKEN_TTL_MINUTES: Record<AuthTokenType, number> = {
  PASSWORD_RESET: 30,
  INVITE: 60 * 24 * 7,
};

/** Issue a single-use token; any earlier unused token of the same type for the user is revoked. */
export async function issueToken(userId: string, type: AuthTokenType): Promise<string> {
  const raw = randomToken();
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.authToken.create({
      data: { userId, type, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + TOKEN_TTL_MINUTES[type] * 60_000) },
    }),
  ]);
  return raw;
}

/** Look up a live token without consuming it. */
export async function findLiveToken(raw: string, type: AuthTokenType) {
  const t = await prisma.authToken.findUnique({ where: { tokenHash: sha256(raw) }, include: { user: true } });
  if (!t || t.type !== type || t.usedAt || t.expiresAt < new Date() || !t.user.active) return null;
  return t;
}

/** Atomically consume a token. Returns false if it was already used (race-safe). */
export async function consumeToken(id: string): Promise<boolean> {
  const r = await prisma.authToken.updateMany({ where: { id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
  return r.count === 1;
}
