'use server';

import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { loadStructure } from '@/lib/strategy/load';
import { entityInput, STARTING_STRUCTURE, STRUCTURE_SOURCE, structureProblems, type EntityInput, type Holding } from '@/lib/strategy/ownership';

type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });

/** Create or update an entity and replace the list of who owns it. */
export async function saveStructureEntity(raw: EntityInput): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await requirePermission('strategy.edit');
    const input = entityInput.parse(raw);
    const { entities, holdings } = await loadStructure();
    const id = input.id ?? 'new';
    if (input.id && !entities.some((e) => e.id === input.id)) throw new Error('That entity no longer exists.');
    for (const o of input.owners) if (o.holderId !== id && !entities.some((e) => e.id === o.holderId)) throw new Error('One of the owners no longer exists.');
    const draftEntity = { id, name: input.name, kind: input.kind, jurisdiction: input.jurisdiction, status: input.status, role: input.role ?? null, notes: input.notes ?? null };
    const draftHoldings: Holding[] = [...holdings.filter((h) => h.heldId !== id), ...input.owners.map((o) => ({ ...o, heldId: id }))];
    const problems = structureProblems([...entities.filter((e) => e.id !== id), draftEntity], draftHoldings);
    if (problems.length) throw new Error(problems[0]);

    const before = input.id ? { entity: entities.find((e) => e.id === id), owners: holdings.filter((h) => h.heldId === id) } : undefined;
    const data = { name: input.name, kind: input.kind, jurisdiction: input.jurisdiction, status: input.status, role: input.role || null, notes: input.notes || null };
    const saved = await prisma.$transaction(async (tx) => {
      const e = input.id ? await tx.structureEntity.update({ where: { id: input.id }, data }) : await tx.structureEntity.create({ data: { ...data, sortOrder: entities.length } });
      await tx.shareholding.deleteMany({ where: { heldId: e.id } });
      if (input.owners.length) await tx.shareholding.createMany({ data: input.owners.map((o) => ({ holderId: o.holderId, heldId: e.id, pct: o.pct, status: o.status, note: o.note || null })) });
      return e;
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: input.id ? 'strategy.entity_updated' : 'strategy.entity_created', entityType: 'StructureEntity', entityId: saved.id, summary: `${input.id ? 'Updated' : 'Added'} ${saved.name} in the group structure`, before, after: { entity: data, owners: input.owners } });
    revalidatePath('/strategy');
    return { ok: true, data: { id: saved.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteStructureEntity(id: string): Promise<ActionResult> {
  try {
    const user = await requirePermission('strategy.edit');
    const e = await prisma.structureEntity.findUnique({ where: { id }, include: { holds: true, ownedBy: true } });
    if (!e) throw new Error('That entity no longer exists.');
    await prisma.structureEntity.delete({ where: { id } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'strategy.entity_deleted', entityType: 'StructureEntity', entityId: id, summary: `Removed ${e.name} from the group structure`, before: e });
    revalidatePath('/strategy');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Starting point: the SA structure from the signed shareholders agreement plus the planned JVs and Mauritius.
 * With `replace`, wipes the current structure first (edits are lost; the audit log keeps a copy).
 */
export async function loadStartingStructure(opts: { replace?: boolean } = {}): Promise<ActionResult> {
  try {
    const user = await requirePermission('strategy.edit');
    const before = await loadStructure();
    if (before.entities.length > 0 && !opts.replace) throw new Error('The structure already has entities.');
    await prisma.$transaction(async (tx) => {
      if (opts.replace) await tx.structureEntity.deleteMany({});
      const ids = new Map<string, string>();
      for (const [i, { key, ...e }] of STARTING_STRUCTURE.entities.entries()) ids.set(key, (await tx.structureEntity.create({ data: { ...e, sortOrder: i } })).id);
      await tx.shareholding.createMany({ data: STARTING_STRUCTURE.holdings.map((h) => ({ holderId: ids.get(h.holder)!, heldId: ids.get(h.held)!, pct: h.pct, status: h.status, note: h.note ?? null })) });
    });
    await audit({
      actorId: user.id,
      actorLabel: user.email,
      action: opts.replace ? 'strategy.structure_replaced' : 'strategy.structure_started',
      entityType: 'StructureEntity',
      summary: `${opts.replace ? 'Replaced' : 'Started'} the group structure with ${STARTING_STRUCTURE.entities.length} entities (${STRUCTURE_SOURCE})`,
      before: before.entities.length ? before : undefined,
    });
    revalidatePath('/strategy');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
