import type { ScenarioDraft } from './scenario';

/** Sensitivity adjustments as % changes (0 = as modelled). */
export interface Sensitivity {
  quantityPct: number;
  monthlyFeePct: number;
  costPct: number;
}

export const NO_SENSITIVITY: Sensitivity = { quantityPct: 0, monthlyFeePct: 0, costPct: 0 };

export const SENSITIVITY_RANGE = {
  quantityPct: { min: -50, max: 100, step: 5, label: 'Quantity' },
  monthlyFeePct: { min: -30, max: 30, step: 1, label: 'Monthly fee' },
  costPct: { min: -30, max: 30, step: 1, label: 'Device cost' },
} as const;

/**
 * Apply what-if adjustments to a scenario without changing it. Quantities round to whole units
 * (never below 0); fees and costs scale exactly — the engine still never rounds.
 */
export function applySensitivity(d: ScenarioDraft, s: Sensitivity): ScenarioDraft {
  if (!s.quantityPct && !s.monthlyFeePct && !s.costPct) return d;
  return {
    ...d,
    lines: d.lines.map((l) => ({
      ...l,
      quantity: Math.max(0, Math.round(l.quantity * (1 + s.quantityPct / 100))),
      monthlyFee: l.monthlyFee * (1 + s.monthlyFeePct / 100),
      unitCost: l.unitCost * (1 + s.costPct / 100),
    })),
  };
}

/**
 * Scenario colours in fixed order (never cycled): sales in hardware orange, others in blue, aqua,
 * violet, magenta; anything beyond that is neutral grey, identified by its label.
 */
export function seriesColours(types: ScenarioDraft['type'][]): string[] {
  const order = ['var(--series-annuity)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)'];
  let i = 0;
  let sales = 0;
  return types.map((t) => (t === 'SALE' ? (sales++ === 0 ? 'var(--series-hardware)' : 'var(--series-other)') : (order[i++] ?? 'var(--series-other)')));
}

/** Month-by-month cash flow as CSV (amounts unrounded to the cent, excl. VAT) for Excel. */
export function cashFlowCsv(name: string, months: { month: number; inflowHardware: number; inflowAnnuity: number; outflowHardwarePurchase: number; outflowAdditional: number; outflowServices?: number; outflowFunding: number; net: number; cumulative: number }[]): string {
  const head = ['Month', 'Hardware income', 'Annuity income', 'Hardware purchase', 'Additional costs', 'Service costs', 'Funder payments', 'Net cash flow', 'Cumulative'];
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = months.map((m) => [m.month, m.inflowHardware, m.inflowAnnuity, -m.outflowHardwarePurchase, -m.outflowAdditional, -(m.outflowServices ?? 0), -m.outflowFunding, m.net, m.cumulative].map((v, i) => (i === 0 ? String(v) : (v as number).toFixed(2))).join(','));
  return [esc(`${name} — cash flow (ZAR excl. VAT)`), head.join(','), ...rows].join('\n');
}
