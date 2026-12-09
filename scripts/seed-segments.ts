/**
 * The regional pillars the business runs on (owner, 9 Dec 2026). Create-only: added when there are no
 * pillars yet; after that, people add, rename, archive and add sub-sets on Strategy → Regional.
 *
 *   npx tsx scripts/seed-segments.ts
 */

import { PrismaClient } from '@prisma/client';
import { DEFAULT_PILLARS } from '../lib/strategy/segments';

async function main() {
  const prisma = new PrismaClient();
  try {
    if (await prisma.strategySegment.count()) return console.info('[segments] pillars already set up (left alone)');
    await prisma.strategySegment.createMany({ data: DEFAULT_PILLARS.map((name, sortOrder) => ({ name, sortOrder })) });
    await prisma.auditLog.create({ data: { actorLabel: 'seed-segments', action: 'strategy.segment_added', entityType: 'StrategySegment', entityId: 'seed', summary: `Added the regional pillars: ${DEFAULT_PILLARS.join(', ')}` } });
    console.info(`[segments] Added ${DEFAULT_PILLARS.length} regional pillars`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
