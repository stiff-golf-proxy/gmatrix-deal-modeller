/**
 * Load the GMatrix-folder opportunities (aMadlozi, Netstream, Pecanwood / Bidvest Protea Coin,
 * Prodigy Digital, Fidelity ADT) with their programme models into the deal library.
 *
 *   npx tsx scripts/import-programmes.ts [--owner someone@company.co.za] [--only amadlozi,netstream] [--new-only]
 *
 * Idempotent: running it again updates the same deals. --new-only creates missing deals and leaves
 * the rest untouched. On Railway, IMPORT_OPPORTUNITIES=new runs the safe --new-only import on every
 * deploy; IMPORT_OPPORTUNITIES=true overwrites the imported deals, so use it for one deploy only.
 * IMPORT_ONLY (e.g. "fidelity") limits a run to those opportunities, like --only.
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
  const only = (arg('only') ?? (process.env.IMPORT_ONLY || undefined))?.split(',').map((s) => s.trim());
  const records = Object.entries(ALL_PROGRAMMES)
    .filter(([k]) => !only || only.includes(k))
    .map(([, r]) => r);
  const out = await importOpportunities(prisma, records, { ownerEmail: arg('owner') ?? process.env.IMPORT_OWNER_EMAIL, actorLabel: 'import-programmes', newOnly: process.argv.includes('--new-only') });
  for (const r of out) console.info(`[import] ${r.skipped ? (r.ownerChanged ? 'already in, owner changed only:' : 'already in, left alone:') : r.created ? 'created' : 'updated'} ${r.reference} (${r.key})${r.customerCreated ? ' + new customer' : ''}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('[import] failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
