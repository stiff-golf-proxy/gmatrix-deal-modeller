import 'server-only';
import type { DealScenario, DealLine, AdditionalCost, Deal, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { can } from '@/lib/auth/permissions';
import { runScenario, type ScenarioResult } from '@/lib/engine';
import type { CurrentUser } from '@/lib/session';
import { costSourceSchema, DEFAULT_CUSTOM, DEFAULT_FUNDER, DEFAULT_ROLLOUT, DEFAULT_SUBSCRIPTION, rolloutSchema, rolloutTimingSchema, DEFAULT_WORKSHEET, milestoneSchema, priceRuleSchema, qtyRuleSchema, serviceSchema, subscriptionSchema, toEngineInput, worksheetSchema, type LineDraft, type ScenarioDraft } from './scenario';
import { resolveDraft } from './worksheet';
import { z } from 'zod';

/** Stages after which a deal can no longer be edited in place. */
export const LOCKED_STAGES = ['SENT_TO_DRAFTSMITH', 'SIGNED', 'LOST', 'LAPSED'] as const;

export class DealAccessError extends Error {}

export function canViewDeal(user: CurrentUser, deal: Pick<Deal, 'ownerId'>) {
  return deal.ownerId === user.id || can(user.role, 'deals.viewAll');
}

export function canEditDeal(user: CurrentUser, deal: Pick<Deal, 'ownerId' | 'stage' | 'isCurrentVersion'>) {
  if (!deal.isCurrentVersion || (LOCKED_STAGES as readonly string[]).includes(deal.stage)) return false;
  return deal.ownerId === user.id || user.role === 'ADMIN' || user.role === 'MANAGEMENT';
}

const n = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

/** Read a stored JSON value against its schema; anything unreadable falls back rather than breaking the deal. */
function readJson<T>(schema: z.ZodType<T>, v: unknown, fallback: T): T {
  const r = schema.safeParse(v);
  return r.success ? r.data : fallback;
}

const storedWorksheet = z.object({
  worksheet: z.unknown(),
  services: z.unknown(),
  capitalSchedule: z.unknown(),
  supplierSchedule: z.unknown(),
  subscription: z.unknown(),
  costEscalationPct: z.unknown(),
  rollout: z.unknown(),
}).partial();

const lineMetaSchema = z.object({ key: z.string().optional(), qty: qtyRuleSchema.optional(), cost: costSourceSchema.optional(), price: priceRuleSchema.optional(), timing: rolloutTimingSchema.optional() });

function lineMeta(l: Pick<LineDraft, 'key' | 'qty' | 'cost' | 'price' | 'timing'>) {
  const m = { key: l.key, qty: l.qty, cost: l.cost, price: l.price, timing: l.timing };
  return Object.values(m).some((v) => v !== undefined) ? (JSON.parse(JSON.stringify(m)) as Prisma.InputJsonValue) : undefined;
}

function worksheetJson(d: ScenarioDraft): Prisma.InputJsonValue {
  return { worksheet: d.worksheet, services: d.services, capitalSchedule: d.capitalSchedule, supplierSchedule: d.supplierSchedule, subscription: d.subscription, costEscalationPct: d.costEscalationPct, rollout: d.rollout } as unknown as Prisma.InputJsonValue;
}

type ScenarioRow = DealScenario & { lines: DealLine[]; additionalCosts: AdditionalCost[] };

export function scenarioToDraft(s: ScenarioRow): ScenarioDraft {
  const a = (s.assumptions ?? {}) as { billingTiming?: 'ADVANCE' | 'ARREARS'; salePaymentMonth?: number; autoName?: boolean; saleServiceFees?: boolean };
  const w = readJson(storedWorksheet, s.worksheet ?? {}, {});
  return {
    id: s.id,
    name: s.name,
    autoName: a.autoName ?? false,
    type: s.type,
    termMonths: s.termMonths,
    installationFee: n(s.installationFee),
    escalationPct: s.escalationPct,
    platformFeeAnnual: n(s.platformFeeAnnual),
    discountRatePct: s.discountRatePct,
    billingTiming: a.billingTiming ?? 'ARREARS',
    salePaymentMonth: a.salePaymentMonth ?? 0,
    fundingType: s.fundingType,
    funder: { ...DEFAULT_FUNDER, ...((s.funding as object) ?? {}) },
    custom: { ...DEFAULT_CUSTOM, ...((s.custom as object) ?? {}) },
    lines: [...s.lines]
      .sort((x, y) => x.sortOrder - y.sortOrder)
      .map((l) => ({ id: l.id, productId: l.productId, description: l.description, quantity: l.quantity, unitCost: n(l.unitCost), unitSalePrice: n(l.unitSalePrice), monthlyFee: n(l.monthlyFee), ...readJson(lineMetaSchema, l.meta ?? {}, {}) })),
    additionalCosts: s.additionalCosts.map((c) => ({ id: c.id, label: c.label, amount: n(c.amount), frequency: c.frequency, basis: c.basis, classification: c.classification })),
    saleServiceFees: a.saleServiceFees ?? false,
    worksheet: readJson(worksheetSchema, w.worksheet, { ...DEFAULT_WORKSHEET }),
    services: readJson(z.array(serviceSchema), w.services, []),
    capitalSchedule: readJson(z.array(milestoneSchema), w.capitalSchedule, []),
    supplierSchedule: readJson(z.array(milestoneSchema), w.supplierSchedule, []),
    subscription: readJson(subscriptionSchema, w.subscription, { ...DEFAULT_SUBSCRIPTION }),
    costEscalationPct: typeof w.costEscalationPct === 'number' ? w.costEscalationPct : 0,
    rollout: readJson(rolloutSchema, w.rollout, { ...DEFAULT_ROLLOUT }),
  };
}

/** Engine summary stored on the scenario for lists, pipeline and dashboards (no month table). */
export function resultSummary(r: ScenarioResult) {
  const { months: _m, customerPayments: _c, funderSchedule: _f, ...summary } = r;
  return summary;
}

/** Write a validated draft: scenario fields, lines and costs replaced atomically, results recomputed server-side. */
export async function writeScenario(dealId: string, draft: ScenarioDraft, tx: Prisma.TransactionClient = prisma) {
  // The server re-applies every worksheet rule, so stored numbers always match their rules.
  const d = resolveDraft(draft);
  let results: Prisma.InputJsonValue | undefined;
  try {
    results = resultSummary(runScenario(toEngineInput(d))) as unknown as Prisma.InputJsonValue;
  } catch {
    results = undefined; // invalid combination (e.g. custom without schedule) — keep the draft, no results
  }
  await tx.dealLine.deleteMany({ where: { scenarioId: d.id } });
  await tx.additionalCost.deleteMany({ where: { scenarioId: d.id } });
  await tx.dealScenario.update({
    where: { id: d.id, dealId },
    data: {
      name: d.name,
      type: d.type,
      termMonths: d.termMonths,
      installationFee: d.installationFee,
      escalationPct: d.escalationPct,
      platformFeeAnnual: d.platformFeeAnnual,
      discountRatePct: d.discountRatePct,
      fundingType: d.fundingType,
      funding: d.funder,
      custom: d.custom,
      assumptions: { billingTiming: d.billingTiming, salePaymentMonth: d.salePaymentMonth, autoName: d.autoName, saleServiceFees: d.saleServiceFees },
      worksheet: worksheetJson(d),
      results: results ?? undefined,
      lines: { create: d.lines.map((l, i) => ({ productId: l.productId, description: l.description, quantity: l.quantity, unitCost: l.unitCost, unitSalePrice: l.unitSalePrice, monthlyFee: l.monthlyFee, meta: lineMeta(l), sortOrder: i })) },
      additionalCosts: { create: d.additionalCosts.map(({ label, amount, frequency, basis, classification }) => ({ label, amount, frequency, basis, classification })) },
    },
  });
}

export async function loadDeal(id: string) {
  return prisma.deal.findUnique({
    where: { id },
    include: {
      customer: true,
      reseller: true,
      owner: { select: { id: true, name: true } },
      scenarios: { orderBy: { sortOrder: 'asc' }, include: { lines: true, additionalCosts: true } },
    },
  });
}

/** Next human reference: GM-2026-0003. */
export async function nextReference(tx: Prisma.TransactionClient = prisma) {
  const year = new Date().getFullYear();
  const last = await tx.deal.findFirst({ where: { reference: { startsWith: `GM-${year}-` } }, orderBy: { reference: 'desc' }, select: { reference: true } });
  const seq = last ? Number(last.reference.split('-')[2]) + 1 : 1;
  return `GM-${year}-${String(seq).padStart(4, '0')}`;
}

/** Stages at which the deal has been put to the customer; entering one issues (locks) the version. */
export const ISSUED_STAGES = ['PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED'] as const;

/**
 * Copy-on-write versioning. If the current version has been issued, archive it as a read-only
 * snapshot (its own row, pointing at the live deal) and move the live deal to version + 1.
 * The live deal keeps its id, so links, pipeline entries and documents never move.
 * Race-safe: only the caller that clears the lock creates the snapshot.
 */
export async function ensureDraftVersion(dealId: string, tx: Prisma.TransactionClient): Promise<{ versioned: boolean; version: number }> {
  const deal = await tx.deal.findUniqueOrThrow({ where: { id: dealId }, include: { scenarios: { include: { lines: true, additionalCosts: true } } } });
  if (!deal.versionLockedAt) return { versioned: false, version: deal.version };
  const claimed = await tx.deal.updateMany({ where: { id: dealId, versionLockedAt: { not: null } }, data: { versionLockedAt: null, version: { increment: 1 } } });
  if (claimed.count === 0) return { versioned: false, version: deal.version + 1 };

  // An approval covers the version that was approved. Changing the deal withdraws it, and the
  // deal goes back to Negotiation until it is resubmitted.
  if (deal.stage === 'AWAITING_APPROVAL' || deal.stage === 'APPROVED') {
    await tx.approval.updateMany({ where: { dealId, status: 'PENDING' }, data: { status: 'WITHDRAWN', decidedAt: new Date(), comment: 'Withdrawn: the deal was changed after submission.' } });
    await tx.deal.update({ where: { id: dealId }, data: { stage: 'NEGOTIATION', stageChangedAt: new Date(), stageHistory: { create: { fromStage: deal.stage, toStage: 'NEGOTIATION', changedBy: 'system:edited-after-approval' } } } });
  }

  await tx.deal.create({
    data: {
      reference: `${deal.reference}-v${deal.version}`,
      title: deal.title,
      channel: deal.channel,
      customerId: deal.customerId,
      resellerId: deal.resellerId,
      endUserReference: deal.endUserReference,
      ownerId: deal.ownerId,
      stage: deal.stage,
      stageChangedAt: deal.stageChangedAt,
      inPipeline: false,
      expectedCloseDate: deal.expectedCloseDate,
      probabilityPct: deal.probabilityPct,
      contractStartDate: deal.contractStartDate,
      version: deal.version,
      versionLockedAt: deal.versionLockedAt,
      rootDealId: deal.id,
      isCurrentVersion: false,
      notes: deal.notes,
      proposal: deal.proposal ?? undefined,
      programme: deal.programme ?? undefined,
      optionsModel: deal.optionsModel ?? undefined,
      allocation: deal.allocation ?? undefined,
      createdAt: deal.updatedAt, // the moment this version was last changed
      scenarios: {
        create: deal.scenarios.map((s) => ({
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
          results: s.results ?? undefined,
          sortOrder: s.sortOrder,
          lines: { create: s.lines.map((l) => ({ productId: l.productId, description: l.description, quantity: l.quantity, unitCost: l.unitCost, unitSalePrice: l.unitSalePrice, monthlyFee: l.monthlyFee, meta: l.meta ?? undefined, sortOrder: l.sortOrder })) },
          additionalCosts: { create: s.additionalCosts.map((c) => ({ label: c.label, amount: c.amount, frequency: c.frequency, basis: c.basis, classification: c.classification })) },
        })),
      },
    },
  });
  return { versioned: true, version: deal.version + 1 };
}

/** Archived versions of a live deal, newest first. */
export async function listVersions(dealId: string) {
  return prisma.deal.findMany({
    where: { rootDealId: dealId, isCurrentVersion: false },
    orderBy: { version: 'desc' },
    select: { id: true, version: true, stage: true, createdAt: true, versionLockedAt: true, scenarios: { select: { name: true, selected: true, results: true } } },
  });
}
