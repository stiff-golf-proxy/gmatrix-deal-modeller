/**
 * Scenario drafts: the shape the Deal Builder edits, validates and saves. One schema for the UI,
 * the server actions and (later) the AI Advisor's update tools, so all three behave identically.
 */

import { z } from 'zod';
import type { ScenarioInput } from '@/lib/engine';

const num = (min = 0, max = 1e12) => z.number().finite().min(min).max(max);
const pct = num(0, 100);

export const DEFAULT_WORKSHEET = { fxRate: 18, landedFactor: 1, targetMarginPct: 40, roundTo: 0, drivers: [], bands: { driver: null, rows: [] } } as {
  fxRate: number;
  landedFactor: number;
  targetMarginPct: number;
  roundTo: number;
  drivers: { key: string; label: string; value: number }[];
  bands: { driver: string | null; rows: { value: number; marginPct: number }[] };
};
export const DEFAULT_ROLLOUT = { enabled: false, activationLagMonths: 2, waves: [] } as { enabled: boolean; activationLagMonths: number; waves: { label: string; month: number; pct: number }[] };
export const DEFAULT_SUBSCRIPTION = { enabled: false, label: 'Subscription', qty: { mode: 'FIXED' as const }, quantity: 0, monthlyRate: 0 };

// ── Worksheet rules (see lib/deals/worksheet.ts) ──
// A line keeps its resolved rand values (quantity, unitCost, prices) so every consumer and the engine
// read plain numbers. The optional rules below say how those values are derived and are re-applied
// whenever the scenario changes: a quantity that follows a sizing driver, a cost entered in dollars
// and landed, a price set from a target gross margin.

const keySchema = z.string().trim().min(1).max(40);

/** How a quantity is set. LINES (services only): a multiple of the hardware quantity — all lines when `lines` is empty. */
export const qtyRuleSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('FIXED') }),
  z.object({ mode: z.literal('DRIVER'), driver: keySchema, per: num(0, 1e6) }),
  z.object({ mode: z.literal('LINES'), lines: z.array(keySchema).max(50), per: num(0, 1e6) }),
]);

/** How a price is set. MARGIN: cost ÷ (1 − margin), rounded; null margin = the scenario's target margin. */
export const priceRuleSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('MANUAL') }),
  z.object({ mode: z.literal('MARGIN'), marginPct: z.number().min(0).max(95).nullable() }),
]);

/** Cost entered in dollars: unit cost = usd × FX rate (× landed factor when `landed`). */
export const costSourceSchema = z.object({ currency: z.enum(['ZAR', 'USD']), usd: num(0, 1e9), landed: z.boolean() });

/**
 * When a line, service or the subscription rolls out within a phased rollout: with each wave or all with
 * the first, shifted earlier by `leadMonths` (negative = later), going live `lagMonths` after ordering
 * (default: the rollout's go-live lag).
 */
export const rolloutTimingSchema = z.object({ mode: z.enum(['WAVES', 'FIRST']), leadMonths: z.number().int().min(-24).max(24), lagMonths: z.number().int().min(0).max(24).optional() });
export type RolloutTimingDraft = z.infer<typeof rolloutTimingSchema>;

/** Follows the waves exactly — stored as no timing at all. */
export const isDefaultTiming = (t: RolloutTimingDraft | undefined) => !t || (t.mode === 'WAVES' && t.leadMonths === 0 && t.lagMonths === undefined);

export const lineSchema = z.object({
  id: z.string().optional(),
  productId: z.string().nullable(),
  description: z.string().trim().min(1).max(160),
  quantity: z.number().int().min(0).max(1_000_000),
  unitCost: num(),
  unitSalePrice: num(),
  monthlyFee: num(),
  key: keySchema.optional(),
  qty: qtyRuleSchema.optional(),
  cost: costSourceSchema.optional(),
  price: priceRuleSchema.optional(),
  timing: rolloutTimingSchema.optional(),
});

/** A service with its own cost and price: commissioning, installation, platform, connectivity. */
export const serviceSchema = z.object({
  key: keySchema,
  description: z.string().trim().min(1, 'Give the service a name.').max(160),
  kind: z.enum(['ONCE_OFF', 'RECURRING']),
  /** Recurring only: cost and price are per unit per month or per year. */
  period: z.enum(['MONTH', 'YEAR']),
  quantity: z.number().int().min(0).max(10_000_000),
  qty: qtyRuleSchema,
  unitCost: num(),
  cost: costSourceSchema.optional(),
  unitPrice: num(),
  price: priceRuleSchema,
  /** Quoted later (e.g. on survey): listed but left out of every figure. */
  tbc: z.boolean(),
  timing: rolloutTimingSchema.optional(),
});

export const driverSchema = z.object({ key: keySchema, label: z.string().trim().min(1, 'Name the driver.').max(40), value: z.number().int().min(0).max(10_000_000) });

export const worksheetSchema = z.object({
  /** Rand per US dollar for costs entered in dollars. */
  fxRate: num(0.01, 1000),
  /** Freight, duty and clearing multiplier on imported hardware (1.11 = +11%). */
  landedFactor: num(1, 5),
  /** Gross margin on selling price used by lines priced from margin. */
  targetMarginPct: z.number().min(0).max(95),
  /** Round margin-derived prices to the nearest R x (0 = no rounding). */
  roundTo: num(0, 10_000),
  /** What the customer counts — cylinders, sites, vehicles. Quantities can follow these. */
  drivers: z.array(driverSchema).max(12),
  /** Volume bands: re-price the deal at other driver values and margins. */
  bands: z.object({ driver: keySchema.nullable(), rows: z.array(z.object({ value: z.number().int().min(0).max(10_000_000), marginPct: z.number().min(0).max(95) })).max(8) }),
});

export const milestoneSchema = z.object({ month: z.number().int().min(0).max(120), pct: num(0, 100) });

/** Phased deployment: waves of the whole deal, each ordered in a month and live `activationLagMonths` later. */
export const rolloutSchema = z.object({
  enabled: z.boolean(),
  activationLagMonths: z.number().int().min(0).max(24),
  waves: z.array(z.object({ label: z.string().trim().max(40), month: z.number().int().min(0).max(120), pct: num(0, 100) })).max(24),
});

export const subscriptionSchema = z.object({
  enabled: z.boolean(),
  label: z.string().trim().min(1).max(60),
  qty: qtyRuleSchema,
  quantity: z.number().int().min(0).max(10_000_000),
  monthlyRate: num(0, 1e7),
  timing: rolloutTimingSchema.optional(),
});

export const additionalCostSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1, 'Give the cost a label.').max(120),
  amount: num(),
  frequency: z.enum(['ONCE_OFF', 'MONTHLY', 'ANNUAL']),
  basis: z.enum(['PER_UNIT', 'PER_DEAL']),
  classification: z.enum(['HARDWARE', 'ANNUITY']),
});

export const funderSchema = z.object({
  fundedPct: pct,
  depositPct: pct,
  annualRatePct: num(0, 100),
  termMonths: z.number().int().min(1).max(120),
  balloonPct: pct,
  upfrontFee: num(),
});

export const customSchema = z.object({
  depositPct: pct,
  instalments: z.number().int().min(0).max(120),
  frequencyMonths: z.number().int().min(1).max(12),
  annualRatePct: num(0, 100),
  deferredStartMonths: z.number().int().min(0).max(24),
});

export const scenarioDraftSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(60),
  autoName: z.boolean(),
  type: z.enum(['SALE', 'RENTAL', 'CUSTOM']),
  termMonths: z.number().int().min(1).max(120),
  installationFee: num(),
  escalationPct: num(0, 50),
  platformFeeAnnual: num(),
  discountRatePct: num(0, 100),
  billingTiming: z.enum(['ADVANCE', 'ARREARS']),
  salePaymentMonth: z.number().int().min(0).max(12),
  fundingType: z.enum(['OWN_CASH', 'FUNDER']),
  funder: funderSchema,
  custom: customSchema,
  lines: z.array(lineSchema).max(50),
  additionalCosts: z.array(additionalCostSchema).max(50),
  /** Reseller deals: a sale bills each line's monthly service fee every month (decision 2026-11-28). */
  saleServiceFees: z.boolean().default(false),
  worksheet: worksheetSchema.default(() => ({ ...DEFAULT_WORKSHEET })),
  services: z.array(serviceSchema).max(40).default([]),
  /** SALE: customer payment milestones for hardware + once-off services. Empty = all in `salePaymentMonth`. */
  capitalSchedule: z.array(milestoneSchema).max(8).default([]),
  /** When G Matrix pays suppliers for the hardware. Empty = all at month 0. */
  supplierSchedule: z.array(milestoneSchema).max(8).default([]),
  /** RENTAL: all-in fee per counted unit per month. */
  subscription: subscriptionSchema.default(() => ({ ...DEFAULT_SUBSCRIPTION })),
  /** Annual increase on recurring service costs, %. */
  costEscalationPct: num(0, 50).default(0),
  rollout: rolloutSchema.default(() => ({ ...DEFAULT_ROLLOUT })),
});

export type QtyRule = z.infer<typeof qtyRuleSchema>;
export type PriceRule = z.infer<typeof priceRuleSchema>;
export type CostSource = z.infer<typeof costSourceSchema>;
export type ServiceDraft = z.infer<typeof serviceSchema>;
export type DriverDraft = z.infer<typeof driverSchema>;
export type WorksheetDraft = z.infer<typeof worksheetSchema>;
export type Milestone = z.infer<typeof milestoneSchema>;
export type SubscriptionDraft = z.infer<typeof subscriptionSchema>;
export type RolloutDraft = z.infer<typeof rolloutSchema>;

export type LineDraft = z.infer<typeof lineSchema>;
export type AdditionalCostDraft = z.infer<typeof additionalCostSchema>;
export type ScenarioDraft = z.infer<typeof scenarioDraftSchema>;
export type ScenarioType = ScenarioDraft['type'];

export const DEFAULT_FUNDER: ScenarioDraft['funder'] = { fundedPct: 100, depositPct: 0, annualRatePct: 13.75, termMonths: 36, balloonPct: 0, upfrontFee: 0 };
export const DEFAULT_CUSTOM: ScenarioDraft['custom'] = { depositPct: 20, instalments: 18, frequencyMonths: 1, annualRatePct: 0, deferredStartMonths: 0 };

const TYPE_LABEL: Record<ScenarioType, string> = { SALE: 'Sale', RENTAL: 'Rental', CUSTOM: 'Custom' };

/** "Rental 36m", "Sale", "Custom 18m" — used while the user hasn't renamed the scenario. */
export function autoScenarioName(d: Pick<ScenarioDraft, 'type' | 'termMonths' | 'fundingType'>): string {
  if (d.type === 'SALE') return 'Sale';
  return `${TYPE_LABEL[d.type]} ${d.termMonths}m${d.fundingType === 'FUNDER' ? ' · funder' : ''}`;
}

/** Map a validated draft to the engine's input. Funding applies to rental and custom only. */
export function toEngineInput(d: ScenarioDraft): ScenarioInput {
  return {
    type: d.type,
    termMonths: d.termMonths,
    lines: d.lines.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unitCost: l.unitCost,
      unitSalePrice: d.type === 'RENTAL' ? 0 : l.unitSalePrice,
      // A direct sale earns its recurring income from the platform fee only; the line's monthly fee is
      // hidden in the Sale view, so it must not count (it is kept so switching back restores it).
      // A reseller sale bills the line's monthly service fee instead.
      monthlyFee: d.type === 'SALE' && !d.saleServiceFees ? 0 : l.monthlyFee,
      rolloutTiming: l.timing,
    })),
    installationFee: d.installationFee,
    escalationPct: d.escalationPct,
    platformFeeAnnual: d.type === 'SALE' ? d.platformFeeAnnual : 0,
    additionalCosts: d.additionalCosts.map(({ label, amount, frequency, basis, classification }) => ({ label, amount, frequency, basis, classification })),
    discountRatePct: d.discountRatePct,
    funding: d.type !== 'SALE' && d.fundingType === 'FUNDER' ? { type: 'FUNDER', ...d.funder } : { type: 'OWN_CASH' },
    custom: d.type === 'CUSTOM' ? d.custom : undefined,
    billingTiming: d.billingTiming,
    salePaymentMonth: d.salePaymentMonth,
    services: d.services.filter((s) => !s.tbc).map((s) => ({ description: s.description, quantity: s.quantity, kind: s.kind, period: s.period, unitCost: s.unitCost, unitPrice: s.unitPrice, rolloutTiming: s.timing })),
    capitalSchedule: d.type === 'SALE' && d.capitalSchedule.length ? d.capitalSchedule : undefined,
    supplierSchedule: d.supplierSchedule.length ? d.supplierSchedule : undefined,
    subscription: d.type === 'RENTAL' && d.subscription.enabled ? { description: d.subscription.label, quantity: d.subscription.quantity, monthlyRate: d.subscription.monthlyRate, rolloutTiming: d.subscription.timing } : undefined,
    costEscalationPct: d.costEscalationPct,
    rollout: d.rollout.enabled && d.rollout.waves.length ? { waves: d.rollout.waves.map(({ month, pct }) => ({ month, pct })), activationLagMonths: d.rollout.activationLagMonths } : undefined,
  };
}

export interface CatalogueProduct {
  id: string;
  name: string;
  sku: string;
  unitCost: number;
  defaultSalePrice: number;
  defaultMonthlyFee: number;
  defaultPlatformFee: number;
  /** Reseller deals only: monthly service fee per unit on a sale or custom deal. */
  defaultServiceFee?: number;
}

/** A new line from the catalogue: cost is snapshotted, prices pre-filled from list (or reseller) price. */
export function lineFromProduct(p: CatalogueProduct, quantity = 1, type?: ScenarioType): LineDraft {
  return { productId: p.id, description: p.name, quantity, unitCost: p.unitCost, unitSalePrice: p.defaultSalePrice, monthlyFee: monthlyDefault(p, type) };
}

/** The monthly fee a line starts with: on reseller deals a sale or custom deal uses the service fee. */
function monthlyDefault(p: CatalogueProduct, type?: ScenarioType): number {
  return p.defaultServiceFee !== undefined && type && type !== 'RENTAL' ? p.defaultServiceFee : p.defaultMonthlyFee;
}

/** A fresh scenario of the given type, carrying lines over from another scenario when provided. */
export function newScenarioDraft(
  id: string,
  type: ScenarioType,
  defaults: { discountRatePct: number; escalationPct: number; platformFeeAnnual: number },
  from?: Partial<ScenarioDraft>,
): ScenarioDraft {
  const base: ScenarioDraft = {
    id,
    name: '',
    autoName: true,
    type,
    termMonths: 36,
    installationFee: 0,
    escalationPct: type === 'SALE' ? 0 : defaults.escalationPct,
    platformFeeAnnual: defaults.platformFeeAnnual,
    discountRatePct: defaults.discountRatePct,
    billingTiming: 'ARREARS',
    salePaymentMonth: 0,
    fundingType: 'OWN_CASH',
    funder: DEFAULT_FUNDER,
    custom: DEFAULT_CUSTOM,
    lines: [],
    additionalCosts: [],
    saleServiceFees: false,
    worksheet: { ...DEFAULT_WORKSHEET },
    services: [],
    capitalSchedule: [],
    supplierSchedule: [],
    subscription: { ...DEFAULT_SUBSCRIPTION },
    costEscalationPct: 0,
    rollout: { ...DEFAULT_ROLLOUT },
    ...from,
  };
  const draft = { ...base, id, type, lines: (from?.lines ?? []).map(({ id: _id, ...l }) => l), additionalCosts: (from?.additionalCosts ?? []).map(({ id: _id, ...c }) => c) };
  return { ...draft, autoName: true, name: autoScenarioName(draft) };
}

/**
 * When a scenario changes structure (or a new one is made from another), fill any price the new
 * structure needs but the line doesn't have yet — e.g. a sale price on lines copied from a rental —
 * from the catalogue. Prices the user already set are never overwritten.
 */
export function fillMissingPrices(lines: LineDraft[], type: ScenarioType, catalogue: CatalogueProduct[]): LineDraft[] {
  return lines.map((l) => {
    const p = catalogue.find((c) => c.id === l.productId);
    if (!p) return l;
    if (p.defaultServiceFee !== undefined) {
      // Reseller deal: rental rate on rentals, service fee on sales and custom. Swap a fee that was
      // pre-filled for the other structure; keep one the user typed.
      const want = monthlyDefault(p, type);
      const other = type === 'RENTAL' ? p.defaultServiceFee : p.defaultMonthlyFee;
      return {
        ...l,
        unitSalePrice: type !== 'RENTAL' && l.unitSalePrice === 0 ? p.defaultSalePrice : l.unitSalePrice,
        monthlyFee: l.monthlyFee === 0 || l.monthlyFee === other ? want : l.monthlyFee,
      };
    }
    return {
      ...l,
      unitSalePrice: type !== 'RENTAL' && l.unitSalePrice === 0 ? p.defaultSalePrice : l.unitSalePrice,
      monthlyFee: type !== 'SALE' && l.monthlyFee === 0 ? p.defaultMonthlyFee : l.monthlyFee,
    };
  });
}
