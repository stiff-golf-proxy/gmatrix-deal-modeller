'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { canEditDeal, ensureDraftVersion, ISSUED_STAGES, loadDeal, nextReference, scenarioToDraft, writeScenario } from '@/lib/deals/repo';
import { autoScenarioName, fillMissingPrices, lineFromProduct, newScenarioDraft, scenarioDraftSchema, type ScenarioDraft, type ScenarioType } from '@/lib/deals/scenario';
import { channelScenarioDefaults, loadCatalogue } from '@/lib/deals/catalogue';
import { canChangeOwner, ownerProblem } from '@/lib/deals/ownership';
import { parseParty, resellerName, resellerScope } from '@/lib/resellers/access';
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
  // Editing a deal that has been put to the customer archives that version first (brief §8).
  const v = await prisma.$transaction((tx) => ensureDraftVersion(dealId, tx));
  if (v.versioned) {
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.versioned', entityType: 'Deal', entityId: dealId, summary: `Started version ${v.version} of ${deal.reference}; version ${v.version - 1} archived read-only` });
  }
  return { user, deal: { ...deal, version: v.version }, versioned: v.versioned };
}

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });

// ───────────── Create ─────────────

const createSchema = z.object({
  title: z.string().trim().min(2, 'Give the deal a short title.').max(120),
  party: z.string({ error: 'Choose a customer or reseller.' }).min(3, 'Choose a customer or reseller.'),
  endUserReference: z.string().trim().max(160).optional(),
  type: z.enum(['RENTAL', 'SALE', 'CUSTOM']),
});

/** Resolve the party picker to a customer (direct) or a reseller the user may sell through (brief §9.3). */
async function resolveParty(user: { id: string; role: 'ADMIN' | 'MANAGEMENT' | 'SALES' }, v: string) {
  const p = parseParty(v);
  if (!p) return null;
  if (p.customerId) {
    const c = await prisma.customer.findUnique({ where: { id: p.customerId } });
    return c ? { ...p, name: c.companyName } : null;
  }
  const r = await prisma.reseller.findFirst({ where: { id: p.resellerId!, ...resellerScope(user), status: { not: 'TERMINATED' } } });
  return r ? { ...p, name: resellerName(r) } : null;
}

export async function createDeal(_prev: FormState & { id?: string }, form: FormData): Promise<FormState & { id?: string }> {
  const user = await requirePermission('deals.create');
  const parsed = createSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const { title, party, type } = parsed.data;
  const who = await resolveParty(user, party);
  if (!who) return { fieldErrors: { party: 'Choose a customer or reseller.' } };
  const endUserReference = who.channel === 'RESELLER' ? parsed.data.endUserReference || null : null;
  const a = await getSetting('assumptions');

  // A sensible starting point: the main tracker at 1 unit, so results appear immediately.
  const first = await prisma.product.findFirst({ where: { active: true }, orderBy: [{ dealLines: { _count: 'desc' } }, { name: 'asc' }] });
  const { catalogue } = first ? await loadCatalogue({ resellerId: who.resellerId, productIds: [first.id] }) : { catalogue: [] };
  const draft = newScenarioDraft('pending', type, a, { ...channelScenarioDefaults(who.channel), lines: catalogue[0] ? [lineFromProduct(catalogue[0], 1, type)] : [] });

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const deal = await prisma.$transaction(async (tx) => {
        const reference = await nextReference(tx);
        const d = await tx.deal.create({
          data: { reference, title, customerId: who.customerId, resellerId: who.resellerId, channel: who.channel, endUserReference, ownerId: user.id, stage: 'MODELLING', stageHistory: { create: { toStage: 'MODELLING', changedBy: user.id } } },
        });
        const s = await tx.dealScenario.create({ data: { dealId: d.id, name: draft.name, type, termMonths: draft.termMonths, discountRatePct: draft.discountRatePct, selected: true, sortOrder: 0 } });
        await writeScenario(d.id, { ...draft, id: s.id }, tx);
        return d;
      });
      await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.created', entityType: 'Deal', entityId: deal.id, summary: `Created ${deal.reference} — ${title} for ${who.name}${who.channel === 'RESELLER' ? ' (reseller)' : ''}` });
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
export async function saveScenario(dealId: string, draft: ScenarioDraft): Promise<ActionResult<{ savedAt: string; version: number; versioned: boolean }>> {
  try {
    const { user, deal, versioned } = await editableDeal(dealId);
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
    return { ok: true, data: { savedAt: new Date().toISOString(), version: deal.version, versioned } };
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
    let draft = opts.duplicate && from ? { ...from, id: tempId, lines: from.lines.map(({ id: _i, ...l }) => l), additionalCosts: from.additionalCosts.map(({ id: _i, ...c }) => c) } : newScenarioDraft(tempId, opts.type, a, { ...channelScenarioDefaults(deal.channel), ...(from ? { lines: from.lines, additionalCosts: from.additionalCosts, installationFee: from.installationFee, termMonths: from.termMonths, worksheet: from.worksheet, services: from.services, supplierSchedule: from.supplierSchedule, subscription: from.subscription, costEscalationPct: from.costEscalationPct, rollout: from.rollout } : {}) });
    if (opts.duplicate) draft = { ...draft, autoName: false, name: `${draft.name} (copy)`.slice(0, 60) };
    else {
      const { catalogue } = await loadCatalogue({ resellerId: deal.channel === 'RESELLER' ? deal.resellerId : null, productIds: draft.lines.map((l) => l.productId).filter((x): x is string => !!x) });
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

// ───────────── Stage ─────────────

/** Manual stages a user may set. Approval and DraftSmith stages are set by their own workflows. */
const MANUAL_STAGES = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'LOST'] as const;

const stageSchema = z.object({
  stage: z.enum(MANUAL_STAGES),
  lostReason: z.enum(['PRICE', 'COMPETITOR', 'NO_BUDGET', 'TIMING', 'OTHER']).optional(),
  lostReasonNote: z.string().trim().max(500).optional(),
});

export async function updateDealStage(dealId: string, input: z.input<typeof stageSchema>): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal) throw new Error('Deal not found.');
    if (!canEditDeal(user, deal)) throw new Error('This deal can’t be changed — it’s locked or belongs to someone else.');
    const { stage, lostReason, lostReasonNote } = stageSchema.parse(input);
    if (stage === 'LOST' && !lostReason) throw new Error('Choose why the deal was lost.');
    if (stage === deal.stage) return { ok: true };
    const issues = (ISSUED_STAGES as readonly string[]).includes(stage);
    await prisma.deal.update({
      where: { id: dealId },
      data: {
        stage,
        stageChangedAt: new Date(),
        lostReason: stage === 'LOST' ? lostReason : null,
        lostReasonNote: stage === 'LOST' ? (lostReasonNote ?? null) : null,
        // Moving to Proposed or later issues the current version; the next edit starts a new one.
        versionLockedAt: issues ? (deal.versionLockedAt ?? new Date()) : deal.versionLockedAt,
        stageHistory: { create: { fromStage: deal.stage, toStage: stage, changedBy: user.id } },
      },
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.stage_changed', entityType: 'Deal', entityId: dealId, summary: `${deal.reference}: ${deal.stage} → ${stage}${lostReason ? ` (${lostReason})` : ''}`, before: { stage: deal.stage }, after: { stage, lostReason } });
    revalidatePath(`/deals/${dealId}`);
    revalidatePath('/deals');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Clone ─────────────

const cloneSchema = z.object({
  customerId: z.string({ error: 'Choose a customer.' }).min(1, 'Choose a customer.'),
  title: z.string().trim().min(2, 'Give the new deal a short title.').max(120),
  refreshCosts: z.boolean(),
});

/**
 * Clone any deal you can see (including an archived version) as a new Modelling draft, for the same
 * or another customer. Optionally refresh device costs from today's catalogue; prices are kept.
 */
export async function cloneDeal(sourceId: string, input: z.input<typeof cloneSchema>): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await requirePermission('deals.create');
    const src = await loadDeal(sourceId);
    if (!src || !(src.ownerId === user.id || user.role !== 'SALES')) throw new Error('Deal not found.');
    const { customerId, title, refreshCosts } = cloneSchema.parse(input);
    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new Error('Choose a customer.');
    const catalogue = refreshCosts ? await prisma.product.findMany({ where: { id: { in: src.scenarios.flatMap((s) => s.lines.map((l) => l.productId)).filter((x): x is string => !!x) } } }) : [];
    const costOf = (productId: string | null, snapshot: Prisma.Decimal) => (refreshCosts && productId ? (catalogue.find((p) => p.id === productId)?.unitCost ?? snapshot) : snapshot);

    let created: { id: string; reference: string } | null = null;
    for (let attempt = 0; attempt < 3 && !created; attempt++) {
      try {
        created = await prisma.$transaction(async (tx) => {
          const reference = await nextReference(tx);
          return tx.deal.create({
            data: {
              reference,
              title,
              customerId,
              channel: src.channel,
              resellerId: src.resellerId,
              ownerId: user.id,
              stage: 'MODELLING',
              clonedFromId: src.rootDealId ?? src.id,
              stageHistory: { create: { toStage: 'MODELLING', changedBy: user.id } },
              scenarios: {
                create: src.scenarios.map((s) => ({
                  name: s.name,
                  type: s.type,
                  selected: s.selected,
                  termMonths: s.termMonths,
                  installationFee: s.installationFee,
                  escalationPct: s.escalationPct,
                  platformFeeAnnual: s.platformFeeAnnual,
                  discountRatePct: s.discountRatePct,
                  fundingType: s.fundingType,
                  funding: s.funding ?? undefined,
                  custom: s.custom ?? undefined,
                  assumptions: s.assumptions ?? undefined,
                  worksheet: s.worksheet ?? undefined,
                  sortOrder: s.sortOrder,
                  lines: { create: s.lines.map((l) => ({ productId: l.productId, description: l.description, quantity: l.quantity, unitCost: costOf(l.productId, l.unitCost), unitSalePrice: l.unitSalePrice, monthlyFee: l.monthlyFee, meta: l.meta ?? undefined, sortOrder: l.sortOrder })) },
                  additionalCosts: { create: s.additionalCosts.map((c) => ({ label: c.label, amount: c.amount, frequency: c.frequency, basis: c.basis, classification: c.classification })) },
                })),
              },
            },
            select: { id: true, reference: true },
          });
        });
      } catch (e) {
        if (attempt === 2 || !(e instanceof Error) || !e.message.includes('Unique constraint')) throw e;
      }
    }
    // Recompute stored results (costs may have changed).
    const fresh = await loadDeal(created!.id);
    await prisma.$transaction(async (tx) => {
      for (const s of fresh!.scenarios) await writeScenario(created!.id, scenarioToDraft(s), tx);
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.cloned', entityType: 'Deal', entityId: created!.id, summary: `Cloned ${src.reference} as ${created!.reference} for ${customer.companyName}${refreshCosts ? ', costs refreshed from catalogue' : ''}` });
    revalidatePath('/deals');
    return { ok: true, data: { id: created!.id } };
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Model this deal": turn a quick-add opportunity's estimates into a first rental scenario on the
 * most-used product. The estimates stay on the record (history); modelled figures take over.
 */
export async function modelFromEstimate(dealId: string): Promise<ActionResult<{ draft: ScenarioDraft }>> {
  try {
    const { user, deal } = await editableDeal(dealId);
    const existing = await prisma.dealScenario.count({ where: { dealId } });
    if (existing) throw new Error('This deal is already modelled.');
    const p = await prisma.product.findFirst({ where: { active: true }, orderBy: [{ dealLines: { _count: 'desc' } }, { name: 'asc' }] });
    if (!p) throw new Error('Add a product to the catalogue first.');
    const a = await getSetting('assumptions');
    const units = deal.estUnits ?? 1;
    const { catalogue } = await loadCatalogue({ resellerId: deal.channel === 'RESELLER' ? deal.resellerId : null, productIds: [p.id] });
    const fee = deal.estMrr && units ? Number(deal.estMrr) / units : catalogue[0]!.defaultMonthlyFee;
    const line = { ...lineFromProduct(catalogue[0]!, units, 'RENTAL'), monthlyFee: fee };
    const draft = newScenarioDraft('pending', 'RENTAL', a, { ...channelScenarioDefaults(deal.channel), lines: [line] });
    const s = await prisma.$transaction(async (tx) => {
      const row = await tx.dealScenario.create({ data: { dealId, name: draft.name, type: 'RENTAL', termMonths: draft.termMonths, discountRatePct: draft.discountRatePct, selected: true, sortOrder: 0 } });
      await writeScenario(dealId, { ...draft, id: row.id }, tx);
      if (deal.stage === 'LEAD' || deal.stage === 'QUALIFIED') await tx.deal.update({ where: { id: dealId }, data: { stage: 'MODELLING', stageChangedAt: new Date(), stageHistory: { create: { fromStage: deal.stage, toStage: 'MODELLING', changedBy: user.id } } } });
      return row;
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.modelled', entityType: 'Deal', entityId: dealId, summary: `Modelled ${deal.reference} from its estimates (${units} units at R ${fee.toFixed(2)} a month)` });
    const fresh = await prisma.dealScenario.findUniqueOrThrow({ where: { id: s.id }, include: { lines: true, additionalCosts: true } });
    revalidatePath(`/deals/${dealId}`);
    revalidatePath('/pipeline');
    return { ok: true, data: { draft: scenarioToDraft(fresh) } };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Owner ─────────────

/**
 * Hand a deal to someone else. The owner, Admin or Management can do this at any stage. Archived
 * versions move with the live deal so its history stays visible to whoever owns it.
 */
export async function changeDealOwner(dealId: string, newOwnerId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId }, include: { owner: { select: { name: true, email: true } }, reseller: { select: { registeredName: true, tradingName: true, accountManagerId: true } } } });
    if (!deal) throw new Error('Deal not found.');
    if (!canChangeOwner(user, deal)) throw new Error(deal.isCurrentVersion ? 'Only the deal’s owner, Admin or Management can change its owner.' : 'Change the owner on the current version of the deal.');
    const target = await prisma.user.findUnique({ where: { id: z.string().min(1).parse(newOwnerId) }, select: { id: true, name: true, email: true, role: true, active: true } });
    if (!target) throw new Error('That user no longer exists.');
    const problem = ownerProblem(target, { ownerId: deal.ownerId, reseller: deal.reseller ? { name: deal.reseller.tradingName ?? deal.reseller.registeredName, accountManagerId: deal.reseller.accountManagerId } : null });
    if (problem) throw new Error(problem);
    await prisma.$transaction([prisma.deal.update({ where: { id: dealId }, data: { ownerId: target.id } }), prisma.deal.updateMany({ where: { rootDealId: dealId }, data: { ownerId: target.id } })]);
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.owner_changed', entityType: 'Deal', entityId: dealId, summary: `${deal.reference} handed from ${deal.owner.name} to ${target.name}`, before: { ownerId: deal.ownerId, owner: deal.owner.email }, after: { ownerId: target.id, owner: target.email } });
    for (const p of [`/deals/${dealId}`, `/deals/${dealId}/programme`, '/deals', '/pipeline', '/programmes', '/']) revalidatePath(p);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
