/**
 * Create the first Admin (one-off, e.g. `railway run npm run admin:create -- --email you@co.za --name "Your Name"`).
 * Prints a single-use invite link (valid 7 days) so the password is chosen by the person, never
 * typed into a terminal or stored in shell history.
 */

import { PrismaClient } from '@prisma/client';
import { randomBytes, createHash } from 'node:crypto';

const prisma = new PrismaClient();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = (arg('email') ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const name = (arg('name') ?? process.env.ADMIN_NAME ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) {
    console.error('Usage: npm run admin:create -- --email person@company.co.za --name "Full Name"');
    process.exit(1);
  }
  const user = await prisma.user.upsert({ where: { email }, create: { email, name, role: 'ADMIN' }, update: { role: 'ADMIN', active: true } });
  const raw = randomBytes(32).toString('base64url');
  await prisma.authToken.updateMany({ where: { userId: user.id, type: 'INVITE', usedAt: null }, data: { usedAt: new Date() } });
  await prisma.authToken.create({ data: { userId: user.id, type: 'INVITE', tokenHash: createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() + 7 * 24 * 3600_000) } });
  await prisma.auditLog.create({ data: { actorLabel: 'cli', action: 'user.admin_created', entityType: 'User', entityId: user.id, summary: `Admin ${email} created from the command line` } });
  const base = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  console.info(`\nAdmin ready: ${email}\nSet a password here (single use, expires in 7 days):\n\n  ${base}/invite/${raw}\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
