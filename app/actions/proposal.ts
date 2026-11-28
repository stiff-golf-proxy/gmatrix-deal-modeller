'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { canEditDeal } from '@/lib/deals/repo';
import { proposalSettingsSchema, type ProposalSettings } from '@/lib/proposal/model';
import { requireUser } from '@/lib/session';

/** Save the customer-facing proposal settings (theft costs, reduction, options, validity, intro). */
export async function saveProposalSettings(dealId: string, settings: ProposalSettings): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal || !canEditDeal(user, deal)) throw new Error('This proposal can’t be edited.');
    const parsed = proposalSettingsSchema.safeParse(settings);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Some values are invalid.' };
    await prisma.deal.update({ where: { id: dealId }, data: { proposal: parsed.data as unknown as Prisma.InputJsonValue } });
    const recent = await prisma.auditLog.findFirst({ where: { action: 'proposal.updated', entityId: dealId, actorId: user.id, at: { gt: new Date(Date.now() - 10 * 60_000) } } });
    if (!recent) await audit({ actorId: user.id, actorLabel: user.email, action: 'proposal.updated', entityType: 'Deal', entityId: dealId, summary: `Edited the proposal for ${deal.reference}` });
    revalidatePath(`/deals/${dealId}/proposal`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' };
  }
}
