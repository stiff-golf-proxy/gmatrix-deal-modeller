/**
 * Options model: the simple way to shape a deal like Nova Solis (decision Dec 2026). A deal carries
 * exactly three options (A, B, C) on one set of costs, and each option is one of three structures:
 *   SERVICE   a monthly managed-service fee over a term; the fee is shown as hardware rental plus
 *             the standard service fee, and G Matrix funds the hardware (cost of capital applies).
 *   SALE      the units bought outright, plus the standard service fee for a term.
 *   COMBINED  the units sold at cost plus a markup, and a higher monthly fee for a term.
 * Revenue splits into hardware and service; costs are listed once. No installation, funder,
 * escalation or platform fee — those stay in the detailed cockpit. Pure functions only.
 */
import { z } from 'zod';

export const OPTION_KINDS = ['SERVICE', 'SALE', 'COMBINED'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];
export const OPTION_TERMS = [36, 48, 60] as const;

const money = z.number().finite().min(0).max(1e10);

export const dealOptionSchema = z.object({
  id: z.string().min(1).max(40),
  /** What the customer sees it called: "Option A". */
  label: z.string().trim().min(1).max(40),
  kind: z.enum(OPTION_KINDS),
  termMonths: z.number().int().min(1).max(120),
  /** SERVICE: the all-in monthly fee per unit. COMBINED: the monthly fee per unit. */
  monthlyFee: money,
  /** SALE: the price per unit. */
  salePrice: money,
  /** COMBINED: markup on cost (hardware + development per unit), percent. */
  markupPct: z.number().min(0).max(500),
});
export type DealOption = z.infer<typeof dealOptionSchema>;

export const optionsModelSchema = z.object({
  units: z.number().int().min(1).max(10_000_000),
  targetGpPct: z.number().min(0).max(90),
  costs: z.object({
    /** Landed hardware cost per unit, rand. */
    hardwareUnit: money,
    /** Development and certification for the whole deal, rand. */
    developmentTotal: money,
    /** Cost to serve per unit per month: SIM, data, network, cloud, support, warranty reserve. */
    serveMonthly: money,
    /** Cost of capital on hardware G Matrix funds, percent a year, on the average balance. */
    capitalPct: z.number().min(0).max(50),
  }),
  /** The standard service fee per unit per month, the service part of every option. */
  serviceFee: money,
  options: z.array(dealOptionSchema).length(3),
  /** The option put forward to the customer. */
  starredId: z.string().nullable(),
  /** Where the costs come from, shown under the costs. */
  costNote: z.string().max(600).default(''),
});
export type OptionsModel = z.infer<typeof optionsModelSchema>;

export const KIND_LABEL: Record<OptionKind, string> = { SERVICE: 'Lease', SALE: 'Sale + service', COMBINED: 'Combined' };
export const KIND_DESCRIPTION: Record<OptionKind, string> = {
  SERVICE: 'One monthly fee: hardware rental plus the service fee. G Matrix funds the hardware.',
  SALE: 'The customer buys the units, then pays the standard service fee.',
  COMBINED: 'Hardware sold near cost; the margin moves onto a higher monthly fee.',
};

export const optionName = (o: DealOption) => o.label;
/** "Combined · 60 months". */
export const describeOption = (o: DealOption) => `${KIND_LABEL[o.kind]} · ${o.termMonths} months`;

const devPerUnit = (m: OptionsModel) => m.costs.developmentTotal / m.units;
/** Hardware plus development, per unit: the "cost" a COMBINED markup is applied to. */
export const unitCost = (m: OptionsModel) => m.costs.hardwareUnit + devPerUnit(m);
/** Cost of capital per unit over a term: rate × years × average outstanding balance (half). */
export const capitalPerUnit = (m: OptionsModel, term: number) => (m.costs.hardwareUnit * (m.costs.capitalPct / 100) * (term / 12)) / 2;
/** COMBINED: the upfront hardware price, cost plus markup, to the nearest R10. */
export const combinedUpfront = (m: OptionsModel, o: DealOption) => Math.round((unitCost(m) * (1 + o.markupPct / 100)) / 10) * 10;

export interface OptionResult {
  /** Per unit, rand. */
  perUnit: { revenueHardware: number; revenueService: number; hardware: number; development: number; capital: number; serve: number };
  /** Whole fleet, rand. */
  revenue: { hardware: number; service: number; total: number };
  costs: { hardware: number; development: number; capital: number; serve: number; total: number };
  gp: { hardware: number; service: number; total: number };
  margin: { hardware: number | null; service: number | null; total: number | null };
  /** SERVICE: the hardware rental part of the monthly fee. COMBINED/SALE: the upfront price. */
  hardwarePrice: number;
  /** Monthly fee the customer pays per unit. */
  monthly: number;
  /** Cash G Matrix lays out before the fees recover it (whole fleet). */
  peakCash: number;
  /** Month the fees (net of cost to serve) recover hardware and development; 0 = on delivery; null = never. */
  paybackMonth: number | null;
}

const ratio = (a: number, b: number) => (b !== 0 ? a / b : null);

export function runOption(m: OptionsModel, o: DealOption): OptionResult {
  const n = o.termMonths;
  const dev = devPerUnit(m);
  const hw = m.costs.hardwareUnit;
  const serve = m.costs.serveMonthly * n;
  let revenueHardware: number, revenueService: number, capital = 0, hardwarePrice: number, monthly: number;
  if (o.kind === 'SERVICE') {
    hardwarePrice = o.monthlyFee - m.serviceFee;
    monthly = o.monthlyFee;
    revenueHardware = hardwarePrice * n;
    revenueService = m.serviceFee * n;
    capital = capitalPerUnit(m, n);
  } else if (o.kind === 'SALE') {
    hardwarePrice = o.salePrice;
    monthly = m.serviceFee;
    revenueHardware = o.salePrice;
    revenueService = m.serviceFee * n;
  } else {
    hardwarePrice = combinedUpfront(m, o);
    monthly = o.monthlyFee;
    revenueHardware = hardwarePrice;
    revenueService = o.monthlyFee * n;
  }
  const u = m.units;
  const revenue = { hardware: revenueHardware * u, service: revenueService * u, total: (revenueHardware + revenueService) * u };
  const costs = { hardware: hw * u, development: dev * u, capital: capital * u, serve: serve * u, total: (hw + dev + capital + serve) * u };
  const gp = { hardware: revenue.hardware - costs.hardware - costs.development - costs.capital, service: revenue.service - costs.serve, total: 0 };
  gp.total = gp.hardware + gp.service;
  let peakCash = 0;
  let paybackMonth: number | null = 0;
  if (o.kind === 'SERVICE') {
    peakCash = (hw + dev) * u;
    const net = o.monthlyFee - m.costs.serveMonthly;
    paybackMonth = net > 0 ? Math.ceil((hw + dev) / net) : null;
  }
  return {
    perUnit: { revenueHardware, revenueService, hardware: hw, development: dev, capital, serve },
    revenue,
    costs,
    gp,
    margin: { hardware: ratio(gp.hardware, revenue.hardware), service: ratio(gp.service, revenue.service), total: ratio(gp.total, revenue.total) },
    hardwarePrice,
    monthly,
    peakCash,
    paybackMonth,
  };
}

/** The price that earns the target GP: monthly fee (SERVICE, COMBINED) or unit price (SALE). */
export function targetPrice(m: OptionsModel, o: DealOption): number {
  const g = Math.min(0.9, m.targetGpPct / 100);
  if (o.kind === 'SERVICE') return Math.ceil((unitCost(m) + capitalPerUnit(m, o.termMonths)) / (1 - g) / o.termMonths) + m.serviceFee;
  if (o.kind === 'SALE') return Math.ceil(unitCost(m) / (1 - g) / 10) * 10;
  const cost = unitCost(m) + m.costs.serveMonthly * o.termMonths;
  return Math.max(0, Math.ceil((cost / (1 - g) - combinedUpfront(m, o)) / o.termMonths));
}

/** The standard service fee that earns the target GP on the cost to serve. */
export const targetServiceFee = (m: OptionsModel) => Math.ceil(m.costs.serveMonthly / (1 - Math.min(0.9, m.targetGpPct / 100)));

/** Re-price one option (or all) at the target GP. */
export function priceAtTarget(m: OptionsModel, id?: string): OptionsModel {
  return { ...m, options: m.options.map((o) => (id && o.id !== id ? o : o.kind === 'SALE' ? { ...o, salePrice: targetPrice(m, o) } : { ...o, monthlyFee: targetPrice(m, o) })) };
}

/** What the customer pays, per unit: "R 2 050 + R 58 a month". */
export function customerPrice(m: OptionsModel, o: DealOption): { upfront: number; monthly: number } {
  if (o.kind === 'SERVICE') return { upfront: 0, monthly: o.monthlyFee };
  if (o.kind === 'SALE') return { upfront: o.salePrice, monthly: m.serviceFee };
  return { upfront: combinedUpfront(m, o), monthly: o.monthlyFee };
}

/** The three slots: A combined at cost + 10%, B lease, C sale + service, all over 60 months. */
export function defaultOptions(): DealOption[] {
  return [
    { id: 'a', label: 'Option A', kind: 'COMBINED', termMonths: 60, monthlyFee: 0, salePrice: 0, markupPct: 10 },
    { id: 'b', label: 'Option B', kind: 'SERVICE', termMonths: 60, monthlyFee: 0, salePrice: 0, markupPct: 10 },
    { id: 'c', label: 'Option C', kind: 'SALE', termMonths: 60, monthlyFee: 0, salePrice: 0, markupPct: 10 },
  ];
}

/** Change an option's structure (or term) and price it at the target GP. */
export function reshapeOption(m: OptionsModel, id: string, patch: Partial<Pick<DealOption, 'kind' | 'termMonths' | 'markupPct'>>): OptionsModel {
  const next = { ...m, options: m.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) };
  return priceAtTarget(next, id);
}

/** A new model from a few starting figures, every option priced at the target GP. */
export function newOptionsModel(start: { units: number; hardwareUnit: number; developmentTotal?: number; serveMonthly?: number; capitalPct?: number; targetGpPct?: number; costNote?: string }): OptionsModel {
  const base: OptionsModel = {
    units: Math.max(1, Math.round(start.units)),
    targetGpPct: start.targetGpPct ?? 40,
    costs: { hardwareUnit: start.hardwareUnit, developmentTotal: start.developmentTotal ?? 0, serveMonthly: start.serveMonthly ?? 0, capitalPct: start.capitalPct ?? 6 },
    serviceFee: 0,
    options: defaultOptions(),
    starredId: 'a',
    costNote: start.costNote ?? '',
  };
  return priceAtTarget({ ...base, serviceFee: targetServiceFee(base) });
}

/** The option with the most gross profit. */
export function bestOption(m: OptionsModel): { option: DealOption; result: OptionResult } | null {
  let best: { option: DealOption; result: OptionResult } | null = null;
  for (const o of m.options) {
    const result = runOption(m, o);
    if (!best || result.gp.total > best.result.gp.total) best = { option: o, result };
  }
  return best;
}
