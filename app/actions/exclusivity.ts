'use server';

import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { exclusivityInput, STARTING_EXCLUSIVITIES, type ExclusivityInput } from '@/lib/strategy/exclusivity';

type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });
const PATH = '/strategy/exclusivity';

export async function saveExclusivity(raw: ExclusivityInput): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await requirePermission('strategy.edit');
    const input = exclusivityInput.parse(raw);
    if (input.entityId && !(await prisma.structureEntity.findUnique({ where: { id: input.entityId }, select: { id: true } }))) throw new Error('That entity no longer exists.');
    if (input.dealId && !(await prisma.deal.findUnique({ where: { id: input.dealId }, select: { id: true } }))) throw new Error('That deal no longer exists.');
    const data = {
      holder: input.holder,
      entityId: input.entityId || null,
      dealId: input.dealId || null,
      product: input.product,
      sector: input.sector,
      territory: input.territory,
      status: input.status,
      startDate: input.startDate ? new Date(`${input.startDate}T00:00:00Z`) : null,
      termMonths: input.termMonths ?? null,
      fromMonth: input.fromMonth ?? null,
      unitLabel: input.unitLabel || null,
      minimums: [...input.minimums].sort((a, b) => a.year - b.year),
      triggers: [...input.triggers].sort((a, b) => a.units - b.units),
      carveOuts: input.carveOuts || null,
      notes: input.notes || null,
    };
    const before = input.id ? await prisma.exclusivity.findUnique({ where: { id: input.id } }) : null;
    if (input.id && !before) throw new Error('That exclusivity no longer exists.');
    const saved = input.id ? await prisma.exclusivity.update({ where: { id: input.id }, data }) : await prisma.exclusivity.create({ data });
    await audit({
      actorId: user.id,
      actorLabel: user.email,
      action: input.id ? 'strategy.exclusivity_updated' : 'strategy.exclusivity_created',
      entityType: 'Exclusivity',
      entityId: saved.id,
      summary: `${input.id ? 'Updated' : 'Added'} exclusivity: ${saved.holder}, ${saved.product}, ${saved.sector}, ${saved.territory}`,
      before: before ?? undefined,
      after: data,
    });
    revalidatePath(PATH);
    return { ok: true, data: { id: saved.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteExclusivity(id: string): Promise<ActionResult> {
  try {
    const user = await requirePermission('strategy.edit');
    const e = await prisma.exclusivity.findUnique({ where: { id } });
    if (!e) throw new Error('That exclusivity no longer exists.');
    await prisma.exclusivity.delete({ where: { id } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'strategy.exclusivity_deleted', entityType: 'Exclusivity', entityId: id, summary: `Removed exclusivity: ${e.holder}, ${e.product}`, before: e });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** One-off starting point when the map is empty. Links to deals and entities that exist; skips links that don't. */
export async function loadStartingExclusivities(): Promise<ActionResult> {
  try {
    const user = await requirePermission('strategy.edit');
    if ((await prisma.exclusivity.count()) > 0) throw new Error('The exclusivity map already has entries.');
    const created = await prisma.$transaction(async (tx) => {
      let n = 0;
      for (const { entityName, dealKey, ...e } of STARTING_EXCLUSIVITIES) {
        const entity = entityName ? await tx.structureEntity.findFirst({ where: { name: entityName }, select: { id: true } }) : null;
        const deal = dealKey ? await tx.deal.findFirst({ where: { notes: { startsWith: `[import:${dealKey}]` }, isCurrentVersion: true }, select: { id: true } }) : null;
        await tx.exclusivity.create({ data: { ...e, minimums: e.minimums.map((m) => ({ ...m })), triggers: e.triggers.map((t) => ({ ...t })), startDate: e.startDate ? new Date(`${e.startDate}T00:00:00Z`) : null, entityId: entity?.id ?? null, dealId: deal?.id ?? null } });
        n++;
      }
      return n;
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'strategy.exclusivities_started', entityType: 'Exclusivity', summary: `Started the exclusivity map with ${created} entries` });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
