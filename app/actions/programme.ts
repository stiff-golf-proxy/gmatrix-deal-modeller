'use server';

import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { canEditDeal, ensureDraftVersion } from '@/lib/deals/repo';
import { parseProgramme, pipelineEstimates, runProgramme, type ProgrammeDraft } from '@/lib/programme';
import { requireUser } from '@/lib/session';

type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });

/** A programme starting point for a deal that doesn't have one: one product, sold or rented, plus a service. */
function starter(): ProgrammeDraft {
  return {
    archetype: 'OTHER',
    headline: '',
    horizonMonths: 60,
    windowMonths: 36,
    rollout: { unitLabel: 'units', phases: [{ label: 'Rollout', startMonth: 2, endMonth: 13, units: 100 }] },
    streams: [
      { key: 'device-sale', type: 'UNIT_SALE', label: 'Device, bought', group: 'HARDWARE', unitCost: 1_000, costStatus: 'ASSUMED', unitPrice: 2_000, sharePct: 100 },
      { key: 'connectivity', type: 'UNIT_RECURRING', label: 'Connectivity and platform', group: 'RECURRING', unitCost: 20, costStatus: 'ASSUMED', unitPrice: 50, period: 'MONTH', termMonths: 36 },
    ],
  };
}

/** Save a deal's programme. Same permission and versioning rules as editing a scenario. */
export async function saveProgramme(dealId: string, raw: unknown): Promise<ActionResult<{ savedAt: string; version: number }>> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal) throw new Error('Deal not found.');
    if (!canEditDeal(user, deal)) throw new Error('This deal can’t be edited — it’s locked or belongs to someone else.');
    const programme = parseProgramme(raw);
    const result = runProgramme(programme);
    const v = await prisma.$transaction(async (tx) => {
      const ver = await ensureDraftVersion(dealId, tx);
      await tx.deal.update({ where: { id: dealId }, data: { programme: programme as unknown as Prisma.InputJsonValue, ...pipelineEstimates(result) } });
      return ver;
    });
    if (v.versioned) await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.versioned', entityType: 'Deal', entityId: dealId, summary: `Started version ${v.version} of ${deal.reference}; version ${v.version - 1} archived read-only` });
    await audit({
      actorId: user.id,
      actorLabel: user.email,
      action: deal.programme ? 'programme.updated' : 'programme.created',
      entityType: 'Deal',
      entityId: dealId,
      summary: `${deal.programme ? 'Edited' : 'Added'} the programme model on ${deal.reference}`,
      before: (deal.programme ?? undefined) as Prisma.InputJsonValue | undefined,
      after: programme as unknown as Prisma.InputJsonValue,
    });
    revalidatePath(`/deals/${dealId}`);
    revalidatePath(`/deals/${dealId}/programme`);
    revalidatePath('/programmes');
    return { ok: true, data: { savedAt: new Date().toISOString(), version: v.version } };
  } catch (e) {
    return fail(e);
  }
}

export async function startProgramme(dealId: string): Promise<ActionResult> {
  return saveProgramme(dealId, starter());
}
