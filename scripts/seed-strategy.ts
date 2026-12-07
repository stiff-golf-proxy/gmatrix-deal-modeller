/**
 * Bring the Strategy pages up to the signed shareholders agreement, without anyone pressing a button.
 *  - Structure: if it doesn't contain V-Matrix Systems yet (empty, or the earlier draft), it is
 *    replaced with the SHA structure. Once V-Matrix is there, it's left alone, so edits made in the
 *    app survive later deploys.
 *  - Exclusivities: the three on the table are added only when the map is empty; minimums the
 *    starting data has are filled into matching entries that still have none.
 *
 *   npx tsx scripts/seed-strategy.ts
 *
 * On Railway, SEED_STRATEGY=true runs it after migrations on each deploy (safe to leave on).
 */

import { PrismaClient } from '@prisma/client';
import { STRUCTURE_SOURCE } from '../lib/strategy/ownership';
import { fillStartingMinimums, SHA_MARKER, writeStartingExclusivities, writeStartingStructure } from '../lib/strategy/seed';

async function main() {
  const prisma = new PrismaClient();
  const entities = await prisma.structureEntity.findMany({ select: { name: true } });
  if (!entities.some((e) => e.name === SHA_MARKER)) {
    const before = await prisma.structureEntity.findMany({ include: { ownedBy: true } });
    const n = await prisma.$transaction((tx) => writeStartingStructure(tx, { replace: before.length > 0 }));
    await prisma.auditLog.create({
      data: {
        actorLabel: 'seed-strategy',
        action: before.length ? 'strategy.structure_replaced' : 'strategy.structure_started',
        entityType: 'StructureEntity',
        summary: `${before.length ? 'Replaced' : 'Started'} the group structure with ${n} entities (${STRUCTURE_SOURCE})`,
        before: before.length ? JSON.parse(JSON.stringify(before)) : undefined,
      },
    });
    console.info(`[strategy] ${before.length ? `replaced the earlier structure (${before.length} entities)` : 'started the structure'} with the SHA structure: ${n} entities`);
  } else console.info('[strategy] structure already follows the SHA (left alone)');

  if ((await prisma.exclusivity.count()) === 0) {
    const n = await prisma.$transaction((tx) => writeStartingExclusivities(tx));
    await prisma.auditLog.create({ data: { actorLabel: 'seed-strategy', action: 'strategy.exclusivities_started', entityType: 'Exclusivity', summary: `Started the exclusivity map with ${n} entries` } });
    console.info(`[strategy] added ${n} exclusivities`);
  } else {
    const filled = await fillStartingMinimums(prisma);
    for (const holder of filled) await prisma.auditLog.create({ data: { actorLabel: 'seed-strategy', action: 'strategy.exclusivity_updated', entityType: 'Exclusivity', summary: `Added minimums to ${holder}’s exclusivity` } });
    console.info(filled.length ? `[strategy] added minimums to: ${filled.join(', ')}` : '[strategy] exclusivity map already has entries (left alone)');
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('[strategy] failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
