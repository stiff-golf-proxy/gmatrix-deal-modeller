'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { nextReference } from '@/lib/deals/repo';
import { parseParty, resellerName, resellerScope } from '@/lib/resellers/access';
import { requirePermission, requireUser } from '@/lib/session';

type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? 'Check the values.') : e instanceof Error ? e.message : 'Something went wrong.' });

const quickSchema = z.object({
  /** "c:<customerId>", "r:<resellerId>", or null for a new customer. */
  party: z.string().nullable(),
  endUserReference: z.string().trim().max(160).optional(),
  newCustomerName: z.string().trim().max(160),
  title: z.string().trim().max(120),
  estUnits: z.number().int().min(0).max(1_000_000),
  estHardwareValue: z.number().min(0),
  estMrr: z.number().min(0),
  expectedCloseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose an expected close date.'),
  stage: z.enum(['LEAD', 'QUALIFIED']),
});

/** "+ New opportunity": an early lead with a few estimates, before any modelling (brief §6.2). */
export async function quickAddOpportunity(input: z.input<typeof quickSchema>): Promise<Result<{ id: string }>> {
  try {
    const user = await requirePermission('deals.create');
    const v = quickSchema.parse(input);
    const party = parseParty(v.party);
    let customerId = party?.customerId ?? null;
    let name: string;
    if (party?.resellerId) {
      const r = await prisma.reseller.findFirst({ where: { id: party.resellerId, ...resellerScope(user), status: { not: 'TERMINATED' } } });
      if (!r) return { ok: false, error: 'Choose a reseller you manage.' };
      name = resellerName(r);
    } else {
      if (!customerId) {
        if (v.newCustomerName.length < 2) return { ok: false, error: 'Choose a customer or type a new one.' };
        const existing = await prisma.customer.findFirst({ where: { companyName: { equals: v.newCustomerName, mode: 'insensitive' } } });
        customerId = existing?.id ?? (await prisma.customer.create({ data: { companyName: v.newCustomerName } })).id;
      }
      name = (await prisma.customer.findUniqueOrThrow({ where: { id: customerId } })).companyName;
    }
    const deal = await prisma.deal.create({
      data: {
        reference: await nextReference(),
        title: v.title || `${name} opportunity`,
        customerId,
        resellerId: party?.resellerId ?? null,
        channel: party?.resellerId ? 'RESELLER' : 'DIRECT',
        endUserReference: party?.resellerId ? v.endUserReference || null : null,
        ownerId: user.id,
        stage: v.stage,
        expectedCloseDate: new Date(`${v.expectedCloseDate}T00:00:00Z`),
        estUnits: v.estUnits || null,
        estHardwareValue: v.estHardwareValue || null,
        estMrr: v.estMrr || null,
        stageHistory: { create: { toStage: v.stage, changedBy: user.id } },
      },
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.created', entityType: 'Deal', entityId: deal.id, summary: `Added opportunity ${deal.reference} for ${name} (estimate: ${v.estUnits} units, R ${v.estMrr} MRR)` });
    revalidatePath('/pipeline');
    return { ok: true, data: { id: deal.id } };
  } catch (e) {
    return fail(e);
  }
}

const detailsSchema = z.object({
  expectedCloseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  probabilityPct: z.number().min(0).max(100).nullable(),
  nextAction: z.string().trim().max(200).nullable(),
  nextActionDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

/** Close date, probability override and next action. Not versioned — this is pipeline hygiene, not terms. */
export async function updatePipelineDetails(dealId: string, input: z.input<typeof detailsSchema>): Promise<Result> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal || !deal.isCurrentVersion || (deal.ownerId !== user.id && user.role === 'SALES')) throw new Error('Not allowed.');
    const v = detailsSchema.parse(input);
    const after = {
      expectedCloseDate: v.expectedCloseDate ? new Date(`${v.expectedCloseDate}T00:00:00Z`) : null,
      probabilityPct: v.probabilityPct,
      nextAction: v.nextAction || null,
      nextActionDue: v.nextActionDue ? new Date(`${v.nextActionDue}T00:00:00Z`) : null,
    };
    await prisma.deal.update({ where: { id: dealId }, data: after });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.pipeline_updated', entityType: 'Deal', entityId: dealId, summary: `Updated pipeline details for ${deal.reference}`, before: { expectedCloseDate: deal.expectedCloseDate, probabilityPct: deal.probabilityPct, nextAction: deal.nextAction, nextActionDue: deal.nextActionDue }, after });
    revalidatePath('/pipeline');
    revalidatePath(`/deals/${dealId}`);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

