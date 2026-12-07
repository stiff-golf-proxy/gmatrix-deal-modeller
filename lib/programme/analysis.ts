/**
 * Cases, sensitivity and the compact summary used by lists and the portfolio view.
 * Every figure comes from runProgramme; nothing here does its own arithmetic on cash.
 */

import { programmeSchema, type Override, type ProgrammeInput, type Stream } from './schema';
import { resolveCost, resolvePrice, runProgramme, type ProgrammeResult } from './engine';

export interface ProgrammeSummary {
  revenue: number;
  gp: number;
  gm: number | null;
  cashProfit: number;
  cashProfitWindow: number;
  revenueWindow: number;
  peakFunding: number;
  peakMonth: number | null;
  breakevenMonth: number | null;
  lowestBalance: number;
  npv: number;
  irr: number | null;
  riskNpv: number;
  probability: number;
  recurringShare: number | null;
  peakMrr: number;
  units: number;
  /** Share of direct cost that is confirmed (0–1). */
  costConfirmed: number;
  horizon: number;
  windowMonths: number;
}

export function summarise(r: ProgrammeResult): ProgrammeSummary {
  return {
    revenue: r.totals.revenue,
    gp: r.totals.gp,
    gm: r.totals.gm,
    cashProfit: r.totals.cashProfit,
    cashProfitWindow: r.totals.cashProfitWindow,
    revenueWindow: r.totals.revenueWindow,
    peakFunding: r.metrics.peakFunding,
    peakMonth: r.metrics.peakMonth,
    breakevenMonth: r.metrics.breakevenMonth,
    lowestBalance: r.metrics.lowestBalance,
    npv: r.metrics.npv,
    irr: r.metrics.irr,
    riskNpv: r.metrics.riskNpv,
    probability: r.metrics.probability,
    recurringShare: r.metrics.recurringShare,
    peakMrr: r.metrics.peakMrr,
    units: r.metrics.units,
    costConfirmed: r.metrics.confidence.cost.CONFIRMED,
    horizon: r.horizon,
    windowMonths: r.windowMonths,
  };
}

/** Parse loosely-typed JSON into a programme, filling defaults. Throws a readable error. */
export function parseProgramme(raw: unknown): ProgrammeInput {
  const r = programmeSchema.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new Error(`Programme data is not valid: ${first ? `${first.path.join('.')} — ${first.message}` : 'unknown error'}`);
  }
  const keys = new Set<string>();
  for (const s of r.data.streams) {
    if (keys.has(s.key)) throw new Error(`Two streams share the key “${s.key}”.`);
    keys.add(s.key);
  }
  return r.data;
}

/**
 * Apply overrides by path. Array steps match an element's `key`, then its index:
 * "streams.kit-rental.monthlyRent", "drivers.trucks.value", "rollout.phases.1.units", "fundingRatePct".
 */
export function applyOverrides(p: ProgrammeInput, overrides: Override[]): ProgrammeInput {
  const next = structuredClone(p) as unknown as Record<string, unknown>;
  for (const o of overrides) {
    const steps = o.path.split('.');
    let node: unknown = next;
    for (let i = 0; i < steps.length - 1; i++) node = step(node, steps[i]!, o.path);
    const last = steps.at(-1)!;
    if (Array.isArray(node)) {
      const idx = indexOf(node, last);
      if (idx < 0) throw new Error(`Override “${o.path}”: nothing called “${last}”.`);
      node[idx] = o.value;
    } else if (node && typeof node === 'object') (node as Record<string, unknown>)[last] = o.value;
    else throw new Error(`Override “${o.path}” does not point at a field.`);
  }
  return parseProgramme(next);
}

function indexOf(arr: unknown[], s: string): number {
  const byKey = arr.findIndex((x) => x && typeof x === 'object' && (x as { key?: string }).key === s);
  if (byKey >= 0) return byKey;
  return /^\d+$/.test(s) && Number(s) < arr.length ? Number(s) : -1;
}

function step(node: unknown, s: string, path: string): unknown {
  if (Array.isArray(node)) {
    const idx = indexOf(node, s);
    if (idx < 0) throw new Error(`Override “${path}”: nothing called “${s}”.`);
    return node[idx];
  }
  if (node && typeof node === 'object' && s in node) return (node as Record<string, unknown>)[s];
  throw new Error(`Override “${path}”: no “${s}”.`);
}

export interface CaseRun {
  key: string;
  label: string;
  description: string;
  summary: ProgrammeSummary | null;
  cumulative: number[];
  error?: string;
}

export function runCases(p: ProgrammeInput, base?: ProgrammeResult): CaseRun[] {
  const b = base ?? runProgramme(p);
  const out: CaseRun[] = [{ key: 'base', label: 'Base case', description: p.headline, summary: summarise(b), cumulative: b.cumulative }];
  for (const c of p.cases) {
    try {
      const r = runProgramme(applyOverrides(p, c.overrides));
      out.push({ key: c.key, label: c.label, description: c.description, summary: summarise(r), cumulative: r.cumulative });
    } catch (e) {
      out.push({ key: c.key, label: c.label, description: c.description, summary: null, cumulative: [], error: (e as Error).message });
    }
  }
  return out;
}

// ───────────── Sensitivity (tornado) ─────────────

export interface Lever {
  key: string;
  label: string;
  low: { label: string; npv: number; cashProfit: number; peakFunding: number };
  high: { label: string; npv: number; cashProfit: number; peakFunding: number };
}

/** Prices fixed at today's resolved values, so a cost lever shows its effect on margin rather than re-pricing. */
function freezePrices(p: ProgrammeInput): ProgrammeInput {
  return {
    ...p,
    streams: p.streams.map((s): Stream => (s.type === 'UNIT_SALE' || s.type === 'UNIT_RECURRING' ? { ...s, unitPrice: resolvePrice(s, resolveCost(s, p), p), marginPct: null } : s)),
  };
}

const mapStreams = (p: ProgrammeInput, f: (s: Stream) => Stream): ProgrammeInput => ({ ...p, streams: p.streams.map(f) });

function scaleCost(s: Stream, k: number, which: (s: Stream) => boolean): Stream {
  if (!which(s)) return s;
  if (s.type === 'PROJECT') return { ...s, cost: s.cost * k };
  if (s.type === 'FIXED_RECURRING') return { ...s, monthlyCost: s.monthlyCost * k };
  return { ...s, unitCost: s.unitCost * k, costUsd: s.costUsd === undefined ? undefined : s.costUsd * k };
}

function scalePrice(s: Stream, k: number): Stream {
  switch (s.type) {
    case 'PROJECT':
      return { ...s, price: s.price * k };
    case 'FIXED_RECURRING':
      return { ...s, monthlyPrice: s.monthlyPrice * k };
    case 'UNIT_RENTAL':
      return { ...s, monthlyRent: s.monthlyRent * k };
    default:
      return { ...s, unitPrice: s.unitPrice * k };
  }
}

function scaleVolume(p: ProgrammeInput, k: number): ProgrammeInput {
  return {
    ...p,
    drivers: p.drivers.map((d) => (d.key === p.rollout.driver ? { ...d, value: d.value * k } : d)),
    rollout: { ...p.rollout, phases: p.rollout.phases.map((ph) => ({ ...ph, units: ph.units === undefined ? undefined : ph.units * k })) },
  };
}

function shiftRollout(p: ProgrammeInput, months: number): ProgrammeInput {
  const mv = (m: number) => Math.max(1, m + months);
  return {
    ...p,
    rollout: { ...p.rollout, phases: p.rollout.phases.map((ph) => ({ ...ph, startMonth: mv(ph.startMonth), endMonth: mv(ph.endMonth) })) },
    streams: p.streams.map((s): Stream => (s.type !== 'PROJECT' && s.type !== 'FIXED_RECURRING' && s.qty.timing ? { ...s, qty: { ...s.qty, timing: { startMonth: mv(s.qty.timing.startMonth), endMonth: mv(s.qty.timing.endMonth) } } } : s)),
  };
}

export function sensitivity(p: ProgrammeInput): Lever[] {
  const frozen = freezePrices(p);
  const measure = (q: ProgrammeInput) => {
    const r = runProgramme(q);
    return { npv: r.metrics.npv, cashProfit: r.totals.cashProfit, peakFunding: r.metrics.peakFunding };
  };
  const isHardware = (s: Stream) => s.type === 'UNIT_SALE' || s.type === 'UNIT_RENTAL';
  const isRecurring = (s: Stream) => s.type === 'UNIT_RECURRING' || s.type === 'FIXED_RECURRING';
  const levers: { key: string; label: string; low: [string, ProgrammeInput]; high: [string, ProgrammeInput] }[] = [];
  const add = (key: string, label: string, low: [string, ProgrammeInput], high: [string, ProgrammeInput]) => levers.push({ key, label, low, high });

  add('volume', `Volume (${p.rollout.unitLabel})`, ['−25%', scaleVolume(p, 0.75)], ['+25%', scaleVolume(p, 1.25)]);
  add('timing', 'Rollout timing', ['6 months later', shiftRollout(p, 6)], ['3 months sooner', shiftRollout(p, -3)]);
  add('price', 'All prices', ['−10%', mapStreams(frozen, (s) => scalePrice(s, 0.9))], ['+10%', mapStreams(frozen, (s) => scalePrice(s, 1.1))]);
  if (p.streams.some((s) => isHardware(s) && s.enabled)) add('hw-cost', 'Hardware cost', ['+15%', mapStreams(frozen, (s) => scaleCost(s, 1.15, isHardware))], ['−15%', mapStreams(frozen, (s) => scaleCost(s, 0.85, isHardware))]);
  if (p.streams.some((s) => isRecurring(s) && s.enabled)) add('svc-cost', 'Recurring service cost', ['+20%', mapStreams(frozen, (s) => scaleCost(s, 1.2, isRecurring))], ['−20%', mapStreams(frozen, (s) => scaleCost(s, 0.8, isRecurring))]);
  if (p.streams.some((s) => s.type === 'PROJECT' && s.cost > 0)) add('dev-cost', 'Development cost', ['+25%', mapStreams(frozen, (s) => scaleCost(s, 1.25, (x) => x.type === 'PROJECT'))], ['−25%', mapStreams(frozen, (s) => scaleCost(s, 0.75, (x) => x.type === 'PROJECT'))]);
  if (p.streams.some((s) => s.type !== 'PROJECT' && s.type !== 'FIXED_RECURRING' && s.costUsd !== undefined)) add('fx', 'Rand / dollar', ['Rand 10% weaker', { ...frozen, fxRate: p.fxRate * 1.1 }], ['Rand 10% stronger', { ...frozen, fxRate: p.fxRate * 0.9 }]);
  if (p.streams.some((s) => s.type === 'UNIT_RENTAL' && s.enabled)) {
    const bd = (x: number) => mapStreams(p, (s) => (s.type === 'UNIT_RENTAL' ? { ...s, badDebtPct: Math.min(100, Math.max(0, s.badDebtPct + x)) } : s));
    add('bad-debt', 'Bad debt on rent', ['+10 points', bd(10)], ['to 0%', bd(-100)]);
  }
  if (p.fundingBasis !== 'NONE') add('funding', 'Funding rate', [`${p.fundingRatePct * 2}%`, { ...p, fundingRatePct: p.fundingRatePct * 2 }], ['0%', { ...p, fundingRatePct: 0 }]);
  if (p.gates.some((g) => g.probabilityPct !== undefined)) {
    // Risk-weighted levers move the gate odds; their effect is on the risk-weighted figures.
  }

  const out: Lever[] = [];
  for (const l of levers) {
    try {
      out.push({ key: l.key, label: l.label, low: { label: l.low[0], ...measure(l.low[1]) }, high: { label: l.high[0], ...measure(l.high[1]) } });
    } catch {
      /* a lever that produces invalid input is skipped */
    }
  }
  const base = measure(p);
  return out.sort((a, b) => Math.abs(b.high.npv - b.low.npv) - Math.abs(a.high.npv - a.low.npv)).map((l) => ({ ...l, base }) as Lever & { base: typeof base });
}
