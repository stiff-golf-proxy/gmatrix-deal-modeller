/**
 * Scenario drafts: the shape the Deal Builder edits, validates and saves. One schema for the UI,
 * the server actions and (later) the AI Advisor's update tools, so all three behave identically.
 */

import { z } from 'zod';
import type { ScenarioInput } from '@/lib/engine';

const num = (min = 0, max = 1e12) => z.number().finite().min(min).max(max);
const pct = num(0, 100);

export const lineSchema = z.object({
  id: z.string().optional(),
  productId: z.string().nullable(),
  description: z.string().trim().min(1).max(160),
  quantity: z.number().int().min(0).max(1_000_000),
  unitCost: num(),
  unitSalePrice: num(),
  monthlyFee: num(),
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
});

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
