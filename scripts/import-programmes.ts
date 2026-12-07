/**
 * Load the GMatrix-folder opportunities (aMadlozi, Netstream, Pecanwood / Bidvest Protea Coin,
 * Prodigy Digital) with their programme models into the deal library.
 *
 *   npx tsx scripts/import-programmes.ts [--owner someone@company.co.za] [--only amadlozi,netstream]
 *
 * Idempotent: running it again updates the same deals. On Railway, set IMPORT_OPPORTUNITIES=true on the
 * web service for one deploy and bootstrap runs it after migrations; remove the variable afterwards so
 * later deploys don't overwrite edits made in the app.
 */

import { PrismaClient } from '@prisma/client';
import { ALL_PROGRAMMES } from '../lib/programme/fixtures';
import { importOpportunities } from '../lib/programme/import';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const prisma = new PrismaClient();
  const only = arg('only')?.split(',').map((s) => s.trim());
  const records = Object.entries(ALL_PROGRAMMES)
    .filter(([k]) => !only || only.includes(k))
    .map(([, r]) => r);
  const out = await importOpportunities(prisma, records, { ownerEmail: arg('owner') ?? process.env.IMPORT_OWNER_EMAIL, actorLabel: 'import-programmes' });
  for (const r of out) console.info(`[import] ${r.created ? 'created' : 'updated'} ${r.reference} (${r.key})${r.customerCreated ? ' + new customer' : ''}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('[import] failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
