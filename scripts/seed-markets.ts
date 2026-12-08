/**
 * Add the starting candidate countries for Strategy → Markets (lib/research/seed.ts).
 * Create-only and safe to repeat: existing countries keep their scores, stage and notes.
 * No scores are set — every country starts unscored and earns its rank from evidence.
 *
 *   npx tsx scripts/seed-markets.ts
 *
 * On Railway it runs with SEED_STRATEGY=true after migrations.
 */

import { PrismaClient } from '@prisma/client';
import { CANDIDATE_COUNTRIES } from '../lib/research/seed';

async function main() {
  const prisma = new PrismaClient();
  const existing = new Set((await prisma.marketCountry.findMany({ select: { countryCode: true } })).map((c) => c.countryCode));
  const missing = CANDIDATE_COUNTRIES.filter((c) => !existing.has(c));
  if (missing.length) {
    await prisma.marketCountry.createMany({ data: missing.map((countryCode) => ({ countryCode })), skipDuplicates: true });
    await prisma.auditLog.create({ data: { actorLabel: 'seed-markets', action: 'research.countries_seeded', entityType: 'MarketCountry', summary: `Added ${missing.length} candidate countries to Markets (unscored)` } });
    console.info(`[seed-markets] Added ${missing.length} candidate countries`);
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
