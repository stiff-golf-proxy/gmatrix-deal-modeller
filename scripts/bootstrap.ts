/**
 * Runs after migrations on every deploy (Railway pre-deploy). Safe to repeat:
 *  1. If there are no users yet and ADMIN_EMAIL / ADMIN_NAME are set, creates the first Admin and
 *     prints a single-use invite link (7 days) to the deploy log. Never runs again once anyone exists.
 *  2. Seeds idempotently: SEED_SAMPLE_DATA=true loads the full sample set (staging); SEED_CATALOGUE=true
 *     loads only the sample catalogue, agreement library and selection rules (production go-live).
 *     Existing records are never overwritten.
 *  3. IMPORT_OPPORTUNITIES=new adds missing programme opportunities; =true reloads them all (scripts/import-programmes.ts).
 *     IMPORT_OWNER_EMAIL names who owns them (and reassigns earlier imports to that person).
 *  4. LOAD_PRICE_LIST=true adds the price list's products to the catalogue (create-only).
 *  5. SEED_STRATEGY=true brings the Strategy pages up to the signed SHA (scripts/seed-strategy.ts) and
 *     adds the starting resellers to the network map (scripts/seed-network.ts) and the candidate
 *     countries to Markets, unscored (scripts/seed-markets.ts), with desk research as suggested scores
 *     and coverage (scripts/seed-market-research.ts).
 */

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.count();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim();
  if (users === 0 && email && name) {
    const user = await prisma.user.create({ data: { email, name, role: 'ADMIN' } });
    const raw = randomBytes(32).toString('base64url');
    await prisma.authToken.create({ data: { userId: user.id, type: 'INVITE', tokenHash: createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() + 7 * 24 * 3600_000) } });
    await prisma.auditLog.create({ data: { actorLabel: 'bootstrap', action: 'user.admin_created', entityType: 'User', entityId: user.id, summary: `First Admin ${email} created at deploy` } });
    const base = (process.env.APP_URL ?? '').replace(/\/$/, '');
    console.info(`\n[bootstrap] First Admin created: ${email}\n[bootstrap] Set a password (single use, 7 days): ${base}/invite/${raw}\n`);
  } else if (users === 0) {
    console.info('[bootstrap] No users yet. Set ADMIN_EMAIL and ADMIN_NAME and redeploy to create the first Admin.');
  }
  await prisma.$disconnect();
  if (process.env.SEED_SAMPLE_DATA === 'true') execFileSync('npx', ['tsx', 'prisma/seed.ts'], { stdio: 'inherit' });
  else if (process.env.SEED_CATALOGUE === 'true') execFileSync('npx', ['tsx', 'prisma/seed.ts'], { stdio: 'inherit', env: { ...process.env, SEED_CATALOGUE_ONLY: 'true' } });
  // Load the programme opportunities (scripts/import-programmes.ts). "new" only adds missing deals and
  // is safe to leave on; "true" rewrites the imported deals' programmes, so use it for one deploy.
  const importMode = process.env.IMPORT_OPPORTUNITIES;
  if (importMode === 'true') execFileSync('npx', ['tsx', 'scripts/import-programmes.ts'], { stdio: 'inherit' });
  else if (importMode === 'new') execFileSync('npx', ['tsx', 'scripts/import-programmes.ts', '--new-only'], { stdio: 'inherit' });
  // Nova Solis BTT2 deal with options A, B and C (create-only). It writes through lib/deals/repo,
  // which is server-only, hence the react-server condition.
  if (importMode === 'true' || importMode === 'new') execFileSync('npx', ['tsx', '--conditions=react-server', 'scripts/seed-nova-solis.ts'], { stdio: 'inherit' });
  // G Matrix does not do installations (owner, 9 Dec 2026): clear any installation fee on open deals
  // and the wording in the opportunity models. Issued versions keep their record. Idempotent.
  execFileSync('npx', ['tsx', '--conditions=react-server', 'scripts/remove-installation.ts'], { stdio: 'inherit' });
  // Add the price list's products to the catalogue. Create-only, so safe to leave on.
  if (process.env.LOAD_PRICE_LIST === 'true') execFileSync('npx', ['tsx', 'scripts/load-price-list.ts'], { stdio: 'inherit' });
  // Structure from the signed SHA (replaces the earlier draft once) and the starting exclusivities. Safe to leave on.
  if (process.env.SEED_STRATEGY === 'true') {
    execFileSync('npx', ['tsx', 'scripts/seed-strategy.ts'], { stdio: 'inherit' });
    // Fidelity and Harambe JVs dropped from the structure and exclusivities (owner, 9–10 Dec 2026). Idempotent.
    execFileSync('npx', ['tsx', 'scripts/remove-jv-entities.ts'], { stdio: 'inherit' });
    // Starting resellers for the network map (George Spencer, Florida). Create-only.
    execFileSync('npx', ['tsx', 'scripts/seed-network.ts'], { stdio: 'inherit' });
    // Regional pillars (Infrastructure Security, Telcos, Tracking…). Create-only.
    execFileSync('npx', ['tsx', 'scripts/seed-segments.ts'], { stdio: 'inherit' });
    // Candidate countries for Markets, unscored. Create-only.
    execFileSync('npx', ['tsx', 'scripts/seed-markets.ts'], { stdio: 'inherit' });
    // Desk research for those countries: suggested scores and coverage, as research runs. Once per country.
    execFileSync('npx', ['tsx', 'scripts/seed-market-research.ts'], { stdio: 'inherit' });
    // One-time, on the owner's instruction: accept that research's sourced suggestions. Never repeats.
    execFileSync('npx', ['tsx', 'scripts/accept-market-research.ts'], { stdio: 'inherit' });
  }
}

main().catch((e) => {
  console.error('[bootstrap] failed:', e);
  process.exit(1);
});
