/**
 * Options model: the simple way to shape a deal like Nova Solis (decision Dec 2026). A deal carries
 * exactly three options (A, B, C) on one set of costs. Every option is priced in two separate parts,
 * each with its own margin:
 *   hardware  SERVICE (lease): a monthly rental; G Matrix funds the units (cost of capital applies)
 *             SALE / COMBINED: a price per unit, paid on delivery
 *   service   a monthly service fee per unit
 * COMBINED is a sale with the hardware near cost and a higher service fee. No installation, funder,
 * escalation or platform fee — those stay in the detailed cockpit. Pure functions only.
 */
import { z } from 'zod';

export const OPTION_KINDS = ['SERVICE', 'SALE', 'COMBINED'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];
export const OPTION_TERMS = [36, 48, 60] as const;

/** Where a new option starts: hardware and service each at 40%; combined hardware at cost + 10%. */
export const DEFAULT_MARGIN = { hardware: 0.4, service: 0.4, combinedMarkup: 0.1 } as const;

const money = z.number().finite().min(0).max(1e10);

export const dealOptionSchema = z.object({
  id: z.string().min(1).max(40),
  /** What the customer sees it called: "Option A". */
  label: z.string().trim().min(1).max(40),
  kind: z.enum(OPTION_KINDS),
  termMonths: z.number().int().min(1).max(120),
  /** SERVICE: the monthly rental per unit. SALE / COMBINED: the price per unit on delivery. */
  hardwarePrice: money,
  /** The monthly service fee per unit. */
  serviceFee: money,
});
export type DealOption = z.infer<typeof dealOptionSchema>;

export const optionsModelSchema = z.object({
  units: z.number().int().min(1).max(10_000_000),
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
  options: z.array(dealOptionSchema).length(3),
  /** The option put forward to the customer. */
  starredId: z.string().nullable(),
  /** Where the costs come from, shown under the costs. */
  costNote: z.string().max(600).default(''),
});
export type OptionsModel = z.infer<typeof optionsModelSchema>;

export const KIND_LABEL: Record<OptionKind, string> = { SERVICE: 'Lease', SALE: 'Sale + service', COMBINED: 'Combined' };
export const KIND_DESCRIPTION: Record<OptionKind, string> = {
  SERVICE: 'A monthly hardware rental plus the service fee. G Matrix funds the hardware.',
  SALE: 'The customer buys the units, then pays a monthly service fee.',
  COMBINED: 'Hardware sold near cost; the margin is earned on a higher monthly service fee.',
};

const devPerUnit = (m: OptionsModel) => m.costs.developmentTotal / m.units;
/** Hardware plus development, per unit. */
export const unitCost = (m: OptionsModel) => m.costs.hardwareUnit + devPerUnit(m);
/** Cost of capital per unit over a term: rate × years × average outstanding balance (half). */
export const capitalPerUnit = (m: OptionsModel, term: number) => (m.costs.hardwareUnit * (m.costs.capitalPct / 100) * (term / 12)) / 2;
/** What the hardware part has to recover per unit: hardware, development and (lease) capital. */
export const hardwareCostPerUnit = (m: OptionsModel, o: Pick<DealOption, 'kind' | 'termMonths'>) => unitCost(m) + (o.kind === 'SERVICE' ? capitalPerUnit(m, o.termMonths) : 0);

export interface OptionResult {
  /** Whole fleet, rand. */
  revenue: { hardware: number; service: number; total: number };
  costs: { hardware: number; development: number; capital: number; serve: number; total: number };
  gp: { hardware: number; service: number; total: number };
  margin: { hardware: number | null; service: number | null; total: number | null };
  /** What the customer pays per unit. */
  upfront: number;
  monthly: number;
  /** SALE / COMBINED: the unit price as a markup on cost (hardware + development). */
  markup: number | null;
  /** Cash G Matrix lays out before the fees recover it (whole fleet). */
  peakCash: number;
  /** Month the fees (net of cost to serve) recover hardware and development; 0 = on delivery; null = never. */
  paybackMonth: number | null;
}

const ratio = (a: number, b: number) => (b !== 0 ? a / b : null);

export function runOption(m: OptionsModel, o: DealOption): OptionResult {
  const n = o.termMonths;
  const u = m.units;
  const hw = m.costs.hardwareUnit;
  const dev = devPerUnit(m);
  const lease = o.kind === 'SERVICE';
  const capital = lease ? capitalPerUnit(m, n) : 0;
  const revenueHardware = lease ? o.hardwarePrice * n : o.hardwarePrice;
  const revenueService = o.serviceFee * n;
  const revenue = { hardware: revenueHardware * u, service: revenueService * u, total: (revenueHardware + revenueService) * u };
  const serve = m.costs.serveMonthly * n;
  const costs = { hardware: hw * u, development: dev * u, capital: capital * u, serve: serve * u, total: (hw + dev + capital + serve) * u };
  const gp = { hardware: revenue.hardware - costs.hardware - costs.development - costs.capital, service: revenue.service - costs.serve, total: 0 };
  gp.total = gp.hardware + gp.service;
  const monthly = lease ? o.hardwarePrice + o.serviceFee : o.serviceFee;
  let peakCash = 0;
  let paybackMonth: number | null = 0;
  if (lease) {
    peakCash = (hw + dev) * u;
    const net = monthly - m.costs.serveMonthly;
    paybackMonth = net > 0 ? Math.ceil((hw + dev) / net) : null;
  }
  return {
    revenue,
    costs,
    gp,
    margin: { hardware: ratio(gp.hardware, revenue.hardware), service: ratio(gp.service, revenue.service), total: ratio(gp.total, revenue.total) },
    upfront: lease ? 0 : o.hardwarePrice,
    monthly,
    markup: lease ? null : ratio(o.hardwarePrice - unitCost(m), unitCost(m)),
    peakCash,
    paybackMonth,
  };
}

const capMargin = (g: number) => Math.min(0.95, g);
/** The hardware price that earns margin g on the hardware: a rental to R1, a unit price to R10. */
export function hardwarePriceAt(m: OptionsModel, o: Pick<DealOption, 'kind' | 'termMonths'>, g: number): number {
  const need = hardwareCostPerUnit(m, o) / (1 - capMargin(g));
  return o.kind === 'SERVICE' ? Math.ceil(need / o.termMonths) : Math.ceil(need / 10) * 10;
}
/** The monthly service fee that earns margin g on the cost to serve, to R1. */
export const serviceFeeAt = (m: OptionsModel, g: number) => Math.ceil(m.costs.serveMonthly / (1 - capMargin(g)));
/** SALE / COMBINED: the unit price at cost plus a markup, to R10. */
export const priceAtMarkup = (m: OptionsModel, markup: number) => Math.round((unitCost(m) * (1 + markup)) / 10) * 10;

/**
 * Fresh prices for an option of this kind and term: hardware and service each at the default margin;
 * combined has hardware at cost + 10% and a service fee that brings the whole option to 40%.
 */
export function defaultPrices(m: OptionsModel, kind: OptionKind, termMonths: number): Pick<DealOption, 'hardwarePrice' | 'serviceFee'> {
  const serviceFee = serviceFeeAt(m, DEFAULT_MARGIN.service);
  if (kind !== 'COMBINED') return { hardwarePrice: hardwarePriceAt(m, { kind, termMonths }, DEFAULT_MARGIN.hardware), serviceFee };
  const hardwarePrice = priceAtMarkup(m, DEFAULT_MARGIN.combinedMarkup);
  const totalCost = unitCost(m) + m.costs.serveMonthly * termMonths;
  return { hardwarePrice, serviceFee: Math.max(serviceFee, Math.ceil((totalCost / (1 - DEFAULT_MARGIN.hardware) - hardwarePrice) / termMonths)) };
}

/** Change an option's structure (fresh prices) or term (a lease keeps its hardware margin). */
export function reshapeOption(m: OptionsModel, id: string, patch: Partial<Pick<DealOption, 'kind' | 'termMonths'>>): OptionsModel {
  return {
    ...m,
    options: m.options.map((o) => {
      if (o.id !== id) return o;
      const next = { ...o, ...patch };
      if (patch.kind && patch.kind !== o.kind) return { ...next, ...defaultPrices(m, next.kind, next.termMonths) };
      if (next.kind === 'SERVICE' && patch.termMonths && patch.termMonths !== o.termMonths) {
        // Carry the margin in whole percent, so rounding up the old rental doesn't creep it upward.
        const g = Math.floor((runOption(m, o).margin.hardware ?? DEFAULT_MARGIN.hardware) * 100) / 100;
        return { ...next, hardwarePrice: hardwarePriceAt(m, next, g) };
      }
      return next;
    }),
  };
}

/** The three slots: A combined, B lease, C sale + service, all over 60 months. */
export function defaultOptions(m: OptionsModel): DealOption[] {
  return (
    [
      ['a', 'COMBINED'],
      ['b', 'SERVICE'],
      ['c', 'SALE'],
    ] as const
  ).map(([id, kind]) => ({ id, label: `Option ${id.toUpperCase()}`, kind, termMonths: 60, ...defaultPrices(m, kind, 60) }));
}

/** A new model from a few starting figures, every option at the default margins. */
export function newOptionsModel(start: { units: number; hardwareUnit: number; developmentTotal?: number; serveMonthly?: number; capitalPct?: number; costNote?: string }): OptionsModel {
  const base: OptionsModel = {
    units: Math.max(1, Math.round(start.units)),
    costs: { hardwareUnit: start.hardwareUnit, developmentTotal: start.developmentTotal ?? 0, serveMonthly: start.serveMonthly ?? 0, capitalPct: start.capitalPct ?? 6 },
    options: [],
    starredId: 'a',
    costNote: start.costNote ?? '',
  };
  return { ...base, options: defaultOptions(base) };
}

/**
 * Read a stored model. Models saved before split pricing (one target GP, a shared service fee, a
 * combined markup) are converted: the same customer prices, now in two parts.
 */
export function parseOptionsModel(json: unknown): OptionsModel | null {
  const ok = optionsModelSchema.safeParse(json);
  if (ok.success) return ok.data;
  const legacy = z
    .object({
      units: z.number(),
      costs: optionsModelSchema.shape.costs,
      serviceFee: z.number(),
      starredId: z.string().nullable(),
      costNote: z.string().default(''),
      options: z.array(z.object({ id: z.string(), label: z.string(), kind: z.enum(OPTION_KINDS), termMonths: z.number(), monthlyFee: z.number(), salePrice: z.number(), markupPct: z.number() })),
    })
    .safeParse(json);
  if (!legacy.success) return null;
  const l = legacy.data;
  const base: OptionsModel = { units: l.units, costs: l.costs, starredId: l.starredId, costNote: l.costNote, options: [] };
  const options = l.options.map((o) => ({
    id: o.id,
    label: o.label,
    kind: o.kind,
    termMonths: o.termMonths,
    hardwarePrice: o.kind === 'SERVICE' ? Math.max(0, o.monthlyFee - l.serviceFee) : o.kind === 'SALE' ? o.salePrice : priceAtMarkup(base, o.markupPct / 100),
    serviceFee: o.kind === 'COMBINED' ? o.monthlyFee : l.serviceFee,
  }));
  const parsed = optionsModelSchema.safeParse({ ...base, options });
  return parsed.success ? parsed.data : null;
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
