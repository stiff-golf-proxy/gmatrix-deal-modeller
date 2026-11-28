'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { canEditDeal, loadDeal, nextReference, scenarioToDraft, writeScenario } from '@/lib/deals/repo';
import { autoScenarioName, fillMissingPrices, lineFromProduct, newScenarioDraft, scenarioDraftSchema, type ScenarioDraft, type ScenarioType } from '@/lib/deals/scenario';
import { requirePermission, requireUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import type { FormState } from './auth';

/**
 * Deal and scenario server actions. The Deal Builder calls these, and the AI Advisor (step 11) will
 * call the same functions, so chat and manual edits share one code path and one permission check.
 */

type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

async function editableDeal(dealId: string) {
  const user = await requireUser();
  const deal = await prisma.deal.findUnique({ where: { id: dealId } });
  if (!deal) throw new Error('Deal not found.');
  if (!canEditDeal(user, deal)) throw new Error('This deal can’t be edited — it’s locked or belongs to someone else.');
  return { user, deal };
}

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });

// ───────────── Create ─────────────

const createSchema = z.object({
  title: z.string().trim().min(2, 'Give the deal a short title.').max(120),
  customerId: z.string({ error: 'Choose a customer.' }).min(1, 'Choose a customer.'),
  type: z.enum(['RENTAL', 'SALE', 'CUSTOM']),
});

export async function createDeal(_prev: FormState & { id?: string }, form: FormData): Promise<FormState & { id?: string }> {
  const user = await requirePermission('deals.create');
  const parsed = createSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const { title, customerId, type } = parsed.data;
  const customer = await prisma.customer.findUnique({ where: { id: customerId } });
  if (!customer) return { fieldErrors: { customerId: 'Choose a customer.' } };
  const a = await getSetting('assumptions');

  // A sensible starting point: the main tracker at 1 unit, so results appear immediately.
  const first = await prisma.product.findFirst({ where: { active: true }, orderBy: [{ dealLines: { _count: 'desc' } }, { name: 'asc' }] });
  const draft = newScenarioDraft('pending', type, a, {
    lines: first ? [lineFromProduct({ ...first, unitCost: Number(first.unitCost), defaultSalePrice: Number(first.defaultSalePrice), defaultMonthlyFee: Number(first.defaultMonthlyFee), defaultPlatformFee: Number(first.defaultPlatformFee) }, 1)] : [],
  });

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const deal = await prisma.$transaction(async (tx) => {
        const reference = await nextReference(tx);
        const d = await tx.deal.create({
          data: { reference, title, customerId, ownerId: user.id, stage: 'MODELLING', stageHistory: { create: { toStage: 'MODELLING', changedBy: user.id } } },
        });
        const s = await tx.dealScenario.create({ data: { dealId: d.id, name: draft.name, type, termMonths: draft.termMonths, discountRatePct: draft.discountRatePct, selected: true, sortOrder: 0 } });
        await writeScenario(d.id, { ...draft, id: s.id }, tx);
        return d;
      });
      await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.created', entityType: 'Deal', entityId: deal.id, summary: `Created ${deal.reference} — ${title} for ${customer.companyName}` });
      revalidatePath('/deals');
      return { ok: true, id: deal.id };
    } catch (e) {
      if (attempt === 2 || !(e instanceof Error) || !e.message.includes('Unique constraint')) throw e;
    }
  }
  return { error: 'Couldn’t create the deal. Please try again.' };
}

// ───────────── Scenarios ─────────────

/** Autosave target: validates, recomputes results server-side, audits (throttled). */
export async function saveScenario(dealId: string, draft: ScenarioDraft): Promise<ActionResult<{ savedAt: string }>> {
  try {
    const { user } = await editableDeal(dealId);
    const parsed = scenarioDraftSchema.safeParse(draft);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Some inputs are invalid.' };
    const d = parsed.data;
    const name = d.autoName ? autoScenarioName(d) : d.name;
    await prisma.$transaction((tx) => writeScenario(dealId, { ...d, name }, tx));
    await prisma.deal.update({ where: { id: dealId }, data: { updatedAt: new Date() } });

    // One audit row per scenario per user per 10 minutes, updated with the latest state.
    const recent = await prisma.auditLog.findFirst({ where: { action: 'scenario.updated', entityId: d.id, actorId: user.id, at: { gt: new Date(Date.now() - 10 * 60_000) } }, orderBy: { at: 'desc' } });
    const after = { type: d.type, termMonths: d.termMonths, units: d.lines.reduce((s, l) => s + l.quantity, 0), fundingType: d.fundingType, lines: d.lines.length, costs: d.additionalCosts.length };
    if (recent) await prisma.auditLog.update({ where: { id: recent.id }, data: { after, at: new Date() } });
    else await audit({ actorId: user.id, actorLabel: user.email, action: 'scenario.updated', entityType: 'DealScenario', entityId: d.id, summary: `Edited scenario “${name}”`, after });

    revalidatePath(`/deals/${dealId}`);
    return { ok: true, data: { savedAt: new Date().toISOString() } };
  } catch (e) {
    return fail(e);
  }
}

/** Add a scenario: a fresh one of `type`, carrying over the lines of `fromScenarioId` (or duplicating it exactly). */
export async function addScenario(dealId: string, opts: { type: ScenarioType; fromScenarioId?: string; duplicate?: boolean }): Promise<ActionResult<{ draft: ScenarioDraft }>> {
  try {
    const { user } = await editableDeal(dealId);
    const deal = await loadDeal(dealId);
    if (!deal) throw new Error('Deal not found.');
    if (deal.scenarios.length >= 8) throw new Error('A deal can hold up to 8 scenarios. Remove one first.');
    const source = deal.scenarios.find((s) => s.id === opts.fromScenarioId) ?? deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
    const from = source ? scenarioToDraft(source) : undefined;
    const a = await getSetting('assumptions');
    const tempId = randomUUID();
    let draft = opts.duplicate && from ? { ...from, id: tempId, lines: from.lines.map(({ id: _i, ...l }) => l), additionalCosts: from.additionalCosts.map(({ id: _i, ...c }) => c) } : newScenarioDraft(tempId, opts.type, a, from ? { lines: from.lines, additionalCosts: from.additionalCosts, installationFee: from.installationFee, termMonths: from.termMonths } : undefined);
    if (opts.duplicate) draft = { ...draft, autoName: false, name: `${draft.name} (copy)`.slice(0, 60) };
    else {
      const products = await prisma.product.findMany({ where: { id: { in: draft.lines.map((l) => l.productId).filter((x): x is string => !!x) } } });
      const catalogue = products.map((p) => ({ id: p.id, name: p.name, sku: p.sku, unitCost: Number(p.unitCost), defaultSalePrice: Number(p.defaultSalePrice), defaultMonthlyFee: Number(p.defaultMonthlyFee), defaultPlatformFee: Number(p.defaultPlatformFee) }));
      draft = { ...draft, lines: fillMissingPrices(draft.lines, draft.type, catalogue) };
    }

    const created = await prisma.$transaction(async (tx) => {
      const s = await tx.dealScenario.create({ data: { dealId, name: draft.name, type: draft.type, termMonths: draft.termMonths, discountRatePct: draft.discountRatePct, sortOrder: deal.scenarios.length } });
      await writeScenario(dealId, { ...draft, id: s.id }, tx);
      return s;
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'scenario.created', entityType: 'Deal', entityId: dealId, summary: `Added scenario “${draft.name}” to ${deal.reference}` });
    const fresh = await prisma.dealScenario.findUniqueOrThrow({ where: { id: created.id }, include: { lines: true, additionalCosts: true } });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true, data: { draft: scenarioToDraft(fresh) } };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteScenario(dealId: string, scenarioId: string): Promise<ActionResult> {
  try {
    const { user } = await editableDeal(dealId);
    const scenarios = await prisma.dealScenario.findMany({ where: { dealId }, orderBy: { sortOrder: 'asc' } });
    const target = scenarios.find((s) => s.id === scenarioId);
    if (!target) throw new Error('Scenario not found.');
    if (scenarios.length === 1) throw new Error('A deal needs at least one scenario.');
    await prisma.$transaction(async (tx) => {
      await tx.dealScenario.delete({ where: { id: scenarioId } });
      if (target.selected) {
        const next = scenarios.find((s) => s.id !== scenarioId)!;
        await tx.dealScenario.update({ where: { id: next.id }, data: { selected: true } });
      }
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'scenario.deleted', entityType: 'Deal', entityId: dealId, summary: `Removed scenario “${target.name}”` });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Mark the scenario the deal is proposed on — it drives pipeline values and the proposal. */
export async function selectScenario(dealId: string, scenarioId: string): Promise<ActionResult> {
  try {
    const { user } = await editableDeal(dealId);
    const s = await prisma.dealScenario.findFirst({ where: { id: scenarioId, dealId } });
    if (!s) throw new Error('Scenario not found.');
    await prisma.$transaction([prisma.dealScenario.updateMany({ where: { dealId }, data: { selected: false } }), prisma.dealScenario.update({ where: { id: scenarioId }, data: { selected: true } })]);
    await audit({ actorId: user.id, actorLabel: user.email, action: 'scenario.selected', entityType: 'Deal', entityId: dealId, summary: `Selected scenario “${s.name}”` });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function renameDeal(dealId: string, title: string): Promise<ActionResult> {
  try {
    const { user, deal } = await editableDeal(dealId);
    const t = z.string().trim().min(2).max(120).parse(title);
    await prisma.deal.update({ where: { id: dealId }, data: { title: t } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.renamed', entityType: 'Deal', entityId: dealId, summary: `Renamed to “${t}”`, before: { title: deal.title }, after: { title: t } });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
