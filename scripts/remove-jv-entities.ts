/**
 * The Fidelity and Harambe JVs are no longer part of the group structure (owner, 9 Dec 2026).
 * Deletes the partners and the JV IP Cos from Strategy → Ownership (their shareholdings go with them)
 * and the Fidelity and Harambe exclusivities from Strategy → Exclusivity. Audited; idempotent.
 *
 *   npx tsx scripts/remove-jv-entities.ts
 */

import { PrismaClient } from '@prisma/client';

const NAMES = ['Fidelity ADT', 'Harambe', 'Fidelity JV IP Co', 'Harambe JV IP Co'];

async function main() {
  const prisma = new PrismaClient();
  const exclusivities = await prisma.exclusivity.findMany({ where: { OR: [{ holder: { contains: 'fidelity', mode: 'insensitive' } }, { holder: { contains: 'harambe', mode: 'insensitive' } }] } });
  if (exclusivities.length) {
    await prisma.$transaction(async (tx) => {
      await tx.exclusivity.deleteMany({ where: { id: { in: exclusivities.map((e) => e.id) } } });
      await tx.auditLog.create({
        data: {
          actorLabel: 'remove-jv-entities',
          action: 'strategy.exclusivities_removed',
          entityType: 'Exclusivity',
          summary: `Removed the exclusivities held by ${[...new Set(exclusivities.map((e) => e.holder))].join(', ')}`,
          before: JSON.parse(JSON.stringify(exclusivities)),
        },
      });
    });
    console.info(`[exclusivity] removed ${exclusivities.length}: ${exclusivities.map((e) => `${e.holder} (${e.product})`).join(', ')}`);
  } else console.info('[exclusivity] Fidelity and Harambe exclusivities already removed');

  const found = await prisma.structureEntity.findMany({ where: { name: { in: NAMES } }, include: { holds: true, ownedBy: true } });
  if (!found.length) {
    console.info('[structure] Fidelity and Harambe JVs already removed');
    return prisma.$disconnect();
  }
  await prisma.$transaction(async (tx) => {
    await tx.structureEntity.deleteMany({ where: { id: { in: found.map((e) => e.id) } } });
    await tx.auditLog.create({
      data: {
        actorLabel: 'remove-jv-entities',
        action: 'strategy.structure_entities_removed',
        entityType: 'StructureEntity',
        summary: `Removed ${found.map((e) => e.name).join(', ')} from the group structure`,
        before: JSON.parse(JSON.stringify(found)),
      },
    });
  });
  console.info(`[structure] removed ${found.length} entities: ${found.map((e) => e.name).join(', ')}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('[structure] failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
