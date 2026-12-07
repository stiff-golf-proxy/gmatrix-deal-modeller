import type { Prisma, PrismaClient } from '@prisma/client';
import { STARTING_EXCLUSIVITIES } from './exclusivity';
import { STARTING_STRUCTURE } from './ownership';

type Db = PrismaClient | Prisma.TransactionClient;

/** Name that only appears once the structure is the one from the signed shareholders agreement. */
export const SHA_MARKER = 'V-Matrix Systems';

/** Write the starting structure. With `replace`, the current structure is wiped first. */
export async function writeStartingStructure(db: Db, opts: { replace?: boolean } = {}): Promise<number> {
  if (opts.replace) await db.structureEntity.deleteMany({});
  const ids = new Map<string, string>();
  for (const [i, { key, ...e }] of STARTING_STRUCTURE.entities.entries()) ids.set(key, (await db.structureEntity.create({ data: { ...e, sortOrder: i } })).id);
  await db.shareholding.createMany({ data: STARTING_STRUCTURE.holdings.map((h) => ({ holderId: ids.get(h.holder)!, heldId: ids.get(h.held)!, pct: h.pct, status: h.status, note: h.note ?? null })) });
  return STARTING_STRUCTURE.entities.length;
}

/** Write the starting exclusivities, linking to deals and entities that exist. */
export async function writeStartingExclusivities(db: Db): Promise<number> {
  let n = 0;
  for (const { entityName, dealKey, ...e } of STARTING_EXCLUSIVITIES) {
    const entity = entityName ? await db.structureEntity.findFirst({ where: { name: entityName }, select: { id: true } }) : null;
    const deal = dealKey ? await db.deal.findFirst({ where: { notes: { startsWith: `[import:${dealKey}]` }, isCurrentVersion: true }, select: { id: true } }) : null;
    await db.exclusivity.create({
      data: {
        ...e,
        minimums: e.minimums.map((m) => ({ ...m })),
        triggers: e.triggers.map((t) => ({ ...t })),
        startDate: e.startDate ? new Date(`${e.startDate}T00:00:00Z`) : null,
        entityId: entity?.id ?? null,
        dealId: deal?.id ?? null,
      },
    });
    n++;
  }
  return n;
}
