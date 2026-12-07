/**
 * The deal worksheet: how a scenario's quantities, rand costs and prices are derived.
 *
 * Pure functions over a ScenarioDraft. `resolveDraft` re-applies every rule — sizing drivers, dollar
 * costs × FX × landed factor, prices from target margin — and writes the resulting plain numbers back
 * onto the lines, services and subscription. The engine and every other consumer only ever read those
 * numbers. The Deal Builder resolves on each edit and the server resolves again on save.
 *
 * `costSheet`, `scaleBands` and `fxSensitivity` give the internal cost & margin view: cost, sell and
 * gross profit per line, capital vs recurring, programme totals, volume bands and exchange-rate risk.
 */

import { runScenario, type ScenarioResult } from '@/lib/engine';
import { isDefaultTiming, toEngineInput, type RolloutDraft, type RolloutTimingDraft, type CostSource, type LineDraft, type PriceRule, type QtyRule, type ScenarioDraft, type ServiceDraft } from './scenario';

export const newKey = () => Math.random().toString(36).slice(2, 10);

/** Price that earns `marginPct` gross margin on selling price, rounded to the nearest `roundTo` rand. */
export function priceFromMargin(cost: number, marginPct: number, roundTo: number): number {
  const m = Math.min(95, Math.max(0, marginPct)) / 100;
  const raw = cost / (1 - m);
  if (!(roundTo > 0)) return Math.round(raw * 100) / 100;
  // Small epsilon so 397.5 → 400 and float noise like 79.4999999 doesn't flip a rounding.
  return Math.round(raw / roundTo + 1e-9) * roundTo;
}

export function landedCost(src: CostSource | undefined, fallback: number, fxRate: number, landedFactor: number): number {
  if (!src || src.currency !== 'USD') return fallback;
  return src.usd * fxRate * (src.landed ? landedFactor : 1);
}

function driverValue(d: ScenarioDraft, key: string): number | null {
  return d.worksheet.drivers.find((x) => x.key === key)?.value ?? null;
}

function qtyFrom(rule: QtyRule | undefined, current: number, d: ScenarioDraft, lines: LineDraft[]): number {
  if (!rule || rule.mode === 'FIXED') return current;
  if (rule.mode === 'DRIVER') {
    const v = driverValue(d, rule.driver);
    return v === null ? current : Math.round(v * rule.per);
  }
  const picked = rule.lines.length ? lines.filter((l) => l.key && rule.lines.includes(l.key)) : lines;
  return Math.round(picked.reduce((s, l) => s + l.quantity, 0) * rule.per);
}

function priceFrom(rule: PriceRule | undefined, current: number, cost: number, d: ScenarioDraft): number {
  if (!rule || rule.mode === 'MANUAL') return current;
  return priceFromMargin(cost, rule.marginPct ?? d.worksheet.targetMarginPct, d.worksheet.roundTo);
}

/** Re-apply every worksheet rule. Idempotent; lines without a key get one so services can refer to them. */
export function resolveDraft(d: ScenarioDraft): ScenarioDraft {
  const { fxRate, landedFactor } = d.worksheet;
  const lines = d.lines.map((l) => {
    const key = l.key ?? newKey();
    const quantity = qtyFrom(l.qty?.mode === 'LINES' ? undefined : l.qty, l.quantity, d, []);
    const unitCost = landedCost(l.cost, l.unitCost, fxRate, landedFactor);
    const unitSalePrice = priceFrom(l.price, l.unitSalePrice, unitCost, d);
    return { ...l, key, quantity, unitCost, unitSalePrice };
  });
  const services = d.services.map((s) => {
    const quantity = qtyFrom(s.qty, s.quantity, d, lines);
    const unitCost = landedCost(s.cost, s.unitCost, fxRate, landedFactor);
    const unitPrice = priceFrom(s.price, s.unitPrice, unitCost, d);
    return { ...s, quantity, unitCost, unitPrice };
  });
  const sub = d.subscription;
  const subscription = { ...sub, quantity: qtyFrom(sub.qty, sub.quantity, d, lines) };
  return { ...d, lines, services, subscription };
}

/** Rules that point at something that no longer exists — shown as warnings in the builder. */
export function worksheetIssues(d: ScenarioDraft): string[] {
  const issues: string[] = [];
  const keys = new Set(d.worksheet.drivers.map((x) => x.key));
  const lineKeys = new Set(d.lines.map((l) => l.key).filter(Boolean));
  for (const l of d.lines) if (l.qty?.mode === 'DRIVER' && !keys.has(l.qty.driver)) issues.push(`“${l.description}” follows a sizing driver that was removed; its quantity is fixed at ${l.quantity}.`);
  for (const s of d.services) {
    if (s.qty.mode === 'DRIVER' && !keys.has(s.qty.driver)) issues.push(`“${s.description}” follows a sizing driver that was removed.`);
    if (s.qty.mode === 'LINES' && s.qty.lines.some((k) => !lineKeys.has(k))) issues.push(`“${s.description}” counts a hardware line that was removed.`);
  }
  const capital = d.capitalSchedule.reduce((t, m) => t + m.pct, 0);
  if (d.type === 'SALE' && d.capitalSchedule.length && Math.abs(capital - 100) > 0.01) issues.push(`Customer payment milestones add up to ${round2(capital)}%, not 100%.`);
  if (d.rollout.enabled) {
    const waves = d.rollout.waves.reduce((t, w) => t + w.pct, 0);
    if (!d.rollout.waves.length) issues.push('The rollout is switched on but has no waves, so everything is treated as deployed at once.');
    else if (Math.abs(waves - 100) > 0.01) issues.push(`Rollout waves add up to ${round2(waves)}%, not 100%.`);
    if (d.type === 'CUSTOM') issues.push('On a custom schedule the rollout phases costs and recurring charges; the hardware payment plan still starts at month 0.');
    const first = Math.min(...d.rollout.waves.filter((w) => w.pct > 0).map((w) => w.month));
    const timed = [...d.lines, ...d.services.filter((sv) => !sv.tbc), ...(hasSubscription(d) ? [{ description: d.subscription.label, timing: d.subscription.timing }] : [])];
    const early = timed.filter((it) => it.timing && it.timing.leadMonths > first).map((it) => it.description);
    if (early.length && Number.isFinite(first)) issues.push(`${early.join(', ')} ${early.length === 1 ? 'is' : 'are'} set to go in before month 0; ordered at month 0 instead. Move the first wave later to show the lead time.`);
  }
  const supplier = d.supplierSchedule.reduce((t, m) => t + m.pct, 0);
  if (d.supplierSchedule.length && Math.abs(supplier - 100) > 0.01) issues.push(`Supplier payments add up to ${round2(supplier)}%, not 100%.`);
  return issues;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ───────────── Cost & margin sheet ─────────────

export type SheetGroup = 'HARDWARE' | 'ONCE_OFF' | 'RECURRING';

export interface SheetRow {
  key: string;
  group: SheetGroup;
  description: string;
  quantity: number;
  /** Unit cost in dollars when entered in dollars. */
  usd: number | null;
  /** Rand unit cost (landed for hardware). Recurring rows: per year. */
  unitCost: number;
  unitPrice: number;
  costExt: number;
  sellExt: number;
  gp: number;
  gm: number | null;
  tbc: boolean;
}

export interface Totals {
  cost: number;
  sell: number;
  gp: number;
  gm: number | null;
}

export interface ProgrammeRow extends Totals {
  years: number;
}

export interface CostSheet {
  rows: SheetRow[];
  hardware: Totals;
  onceOff: Totals;
  /** Hardware + once-off services: what is sold once. */
  capital: Totals;
  /** Recurring services, per year (monthly items × 12). */
  recurring: Totals;
  /** Capital + recurring × years, at today's prices (no escalation) — the familiar 3- and 5-year view. */
  programme: ProgrammeRow[];
  devices: number;
  /** Per unit of the first sizing driver (e.g. per cylinder). */
  perDriver: { label: string; value: number; capital: number; recurringYear: number } | null;
  /** RENTAL: what the subscription and line fees recover each year, against the capital route. */
  subscription: { annual: number; programme: { years: number; recovered: number; capitalRoute: number; cost: number }[] } | null;
  tbc: string[];
}

const totals = (cost: number, sell: number): Totals => ({ cost, sell, gp: sell - cost, gm: Math.abs(sell) < 1e-9 ? null : (sell - cost) / sell });
const sum = (rows: SheetRow[], g: SheetGroup) => {
  const r = rows.filter((x) => x.group === g && !x.tbc);
  return totals(
    r.reduce((s, x) => s + x.costExt, 0),
    r.reduce((s, x) => s + x.sellExt, 0),
  );
};

function row(key: string, group: SheetGroup, description: string, quantity: number, usd: number | null, unitCost: number, unitPrice: number, tbc = false): SheetRow {
  const costExt = quantity * unitCost;
  const sellExt = quantity * unitPrice;
  return { key, group, description, quantity, usd, unitCost, unitPrice, costExt, sellExt, gp: sellExt - costExt, gm: Math.abs(sellExt) < 1e-9 ? null : (sellExt - costExt) / sellExt, tbc };
}

/** The internal cost & margin sheet for a resolved draft. Sell values are the capital-route prices. */
export function costSheet(d: ScenarioDraft, years: number[] = [3, 5]): CostSheet {
  const rows: SheetRow[] = [];
  for (const l of d.lines) {
    if (l.quantity <= 0) continue;
    rows.push(row(l.key ?? l.description, 'HARDWARE', l.description, l.quantity, l.cost?.currency === 'USD' ? l.cost.usd : null, l.unitCost, d.type === 'RENTAL' ? l.unitSalePrice : l.unitSalePrice));
  }
  for (const s of d.services) {
    const perYear = s.kind === 'RECURRING' && s.period === 'MONTH' ? 12 : 1;
    const usd = s.cost?.currency === 'USD' ? s.cost.usd * perYear : null;
    rows.push(row(s.key, s.kind === 'ONCE_OFF' ? 'ONCE_OFF' : 'RECURRING', s.description, s.quantity, usd, s.unitCost * perYear, s.unitPrice * perYear, s.tbc));
  }
  const hardware = sum(rows, 'HARDWARE');
  const onceOff = sum(rows, 'ONCE_OFF');
  const capital = totals(hardware.cost + onceOff.cost, hardware.sell + onceOff.sell);
  const recurring = sum(rows, 'RECURRING');
  const termYears = d.termMonths / 12;
  const ys = [...new Set([...years, ...(years.includes(termYears) ? [] : [termYears])])].sort((a, b) => a - b);
  const programme = ys.map((y) => ({ years: y, ...totals(capital.cost + recurring.cost * y, capital.sell + recurring.sell * y) }));
  const devices = d.lines.reduce((s, l) => s + l.quantity, 0);
  const first = d.worksheet.drivers[0];
  const perDriver = first && first.value > 0 ? { label: first.label, value: first.value, capital: capital.sell / first.value, recurringYear: recurring.sell / first.value } : null;

  let subscription: CostSheet['subscription'] = null;
  if (d.type === 'RENTAL') {
    const monthly = (d.subscription.enabled ? d.subscription.quantity * d.subscription.monthlyRate : 0) + d.lines.reduce((s, l) => s + l.quantity * l.monthlyFee, 0);
    subscription = { annual: monthly * 12, programme: ys.filter((y) => y <= termYears + 1e-9).map((y) => ({ years: y, recovered: monthly * 12 * y, capitalRoute: capital.sell + recurring.sell * y, cost: capital.cost + recurring.cost * y })) };
  }
  return { rows, hardware, onceOff, capital, recurring, programme, devices, perDriver, subscription, tbc: d.services.filter((s) => s.tbc).map((s) => s.description) };
}

// ───────────── Scale bands ─────────────

export interface BandResult {
  value: number;
  marginPct: number;
  devices: number;
  capital: Totals;
  recurring: Totals;
  programme: ProgrammeRow[];
  capitalPerUnit: number | null;
  recurringPerUnitYear: number | null;
}

/** Re-price the deal at each band: the band driver takes the band's value, margin-priced lines the band's margin. */
export function scaleBands(d: ScenarioDraft, years: number[] = [3, 5]): BandResult[] {
  const { driver, rows } = d.worksheet.bands;
  if (!driver || !d.worksheet.drivers.some((x) => x.key === driver)) return [];
  return rows.map(({ value, marginPct }) => {
    const banded = resolveDraft({ ...d, worksheet: { ...d.worksheet, targetMarginPct: marginPct, drivers: d.worksheet.drivers.map((x) => (x.key === driver ? { ...x, value } : x)) } });
    const s = costSheet(banded, years);
    return { value, marginPct, devices: s.devices, capital: s.capital, recurring: s.recurring, programme: s.programme.filter((p) => years.includes(p.years)), capitalPerUnit: value > 0 ? s.capital.sell / value : null, recurringPerUnitYear: value > 0 ? s.recurring.sell / value : null };
  });
}

// ───────────── Exchange-rate risk ─────────────

export interface FxRow {
  fxRate: number;
  deltaPct: number;
  capital: Totals;
  recurring: Totals;
  programme: ProgrammeRow;
}

/**
 * What a rand move does once prices are agreed: dollar costs move with the rate, selling prices stay
 * where they are (margin-priced lines are frozen at today's price).
 */
export function fxSensitivity(d: ScenarioDraft, deltasPct: number[] = [-10, -5, 0, 5, 10], years = 3): FxRow[] {
  const frozen: ScenarioDraft = {
    ...d,
    lines: d.lines.map((l) => ({ ...l, price: { mode: 'MANUAL' } })),
    services: d.services.map((s): ServiceDraft => ({ ...s, price: { mode: 'MANUAL' } })),
  };
  return deltasPct.map((deltaPct) => {
    const fxRate = d.worksheet.fxRate * (1 + deltaPct / 100);
    const s = costSheet(resolveDraft({ ...frozen, worksheet: { ...frozen.worksheet, fxRate } }), [years]);
    return { fxRate, deltaPct, capital: s.capital, recurring: s.recurring, programme: s.programme.find((p) => p.years === years)! };
  });
}

export function usesUsd(d: ScenarioDraft): boolean {
  return d.lines.some((l) => l.cost?.currency === 'USD') || d.services.some((s) => s.cost?.currency === 'USD');
}

// ───────────── Subscription solver ─────────────

export type SolveTarget = { kind: 'MARGIN'; pct: number } | { kind: 'IRR'; pct: number };

/**
 * The lowest monthly subscription rate (to the cent, rounded up) that reaches the target gross margin
 * or IRR over the term. null when no rate up to R 100 000 a unit gets there.
 */
export function solveSubscriptionRate(d: ScenarioDraft, target: SolveTarget): number | null {
  if (d.type !== 'RENTAL' || d.subscription.quantity <= 0) return null;
  const score = (rate: number): number | null => {
    try {
      const r = runScenario(toEngineInput({ ...d, subscription: { ...d.subscription, enabled: true, monthlyRate: rate } }));
      return target.kind === 'MARGIN' ? r.grossMargin.total : r.irr;
    } catch {
      return null;
    }
  };
  const goal = target.pct / 100;
  const ok = (rate: number) => {
    const v = score(rate);
    return v !== null && v >= goal;
  };
  let hi = 1;
  while (!ok(hi)) {
    hi *= 2;
    if (hi > 100_000) return null;
  }
  let lo = 0;
  for (let i = 0; i < 60 && hi - lo > 0.0001; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 100 - 1e-6) / 100;
}

// ───────────── Starting points ─────────────

export function newService(kind: ServiceDraft['kind'], d: ScenarioDraft): ServiceDraft {
  return {
    key: newKey(),
    description: kind === 'ONCE_OFF' ? 'Commissioning' : 'Platform service',
    kind,
    period: 'YEAR',
    quantity: 0,
    qty: { mode: 'LINES', lines: [], per: 1 },
    unitCost: 0,
    cost: { currency: 'ZAR', usd: 0, landed: false },
    unitPrice: 0,
    price: d.worksheet.targetMarginPct > 0 ? { mode: 'MARGIN', marginPct: null } : { mode: 'MANUAL' },
    tbc: false,
  };
}

export function newCustomLine(d: ScenarioDraft): LineDraft {
  return { productId: null, key: newKey(), description: 'New device', quantity: 1, unitCost: 0, unitSalePrice: 0, monthlyFee: 0, qty: { mode: 'FIXED' }, cost: { currency: 'ZAR', usd: 0, landed: true }, price: d.worksheet.targetMarginPct > 0 ? { mode: 'MARGIN', marginPct: null } : { mode: 'MANUAL' } };
}

// ───────────── Phased rollout ─────────────

export interface WaveRow {
  label: string;
  orderMonth: number;
  liveMonth: number;
  pct: number;
  devices: number;
  cumulativeDevices: number;
  /** Capital-route value of the wave (hardware + once-off services). */
  capital: number;
}

/** What each wave deploys, by device count and capital value. */
export function rolloutTimeline(d: ScenarioDraft): WaveRow[] {
  if (!d.rollout.enabled) return [];
  // Only what follows the waves exactly (same order and go-live months) is counted in them; lines on
  // their own timing get their own rows from stagedItems.
  const follows = (t?: RolloutTimingDraft) => isDefaultTiming(t);
  const waveLines = d.lines.filter((l) => follows(l.timing));
  const waveDevices = waveLines.reduce((s, l) => s + l.quantity, 0);
  const waveCapital =
    waveLines.reduce((s, l) => s + l.quantity * l.unitSalePrice, 0) + d.services.filter((sv) => !sv.tbc && sv.kind === 'ONCE_OFF' && follows(sv.timing)).reduce((s, sv) => s + sv.quantity * sv.unitPrice, 0);
  let cum = 0;
  return [...d.rollout.waves]
    .map((w, i) => ({ w, i }))
    .sort((a, b) => a.w.month - b.w.month || a.i - b.i)
    .map(({ w, i }) => {
      const devices = Math.round((waveDevices * w.pct) / 100);
      cum += devices;
      return { label: w.label || `Wave ${i + 1}`, orderMonth: w.month, liveMonth: w.month + d.rollout.activationLagMonths, pct: w.pct, devices, cumulativeDevices: cum, capital: (waveCapital * w.pct) / 100 };
    });
}

export interface StagedRow {
  key: string;
  label: string;
  kind: 'Hardware' | 'Service' | 'Subscription';
  timing: RolloutTimingDraft;
  /** First order and go-live month, as the engine places them (never before month 0). */
  orderMonth: number;
  liveMonth: number;
  /** One order (all with the first wave) or one per wave. */
  orders: number;
}

/** Lines and services that roll out on their own timing rather than evenly with the waves. */
export function stagedItems(d: ScenarioDraft): StagedRow[] {
  if (!d.rollout.enabled || !d.rollout.waves.length) return [];
  const live = d.rollout.waves.filter((w) => w.pct > 0);
  if (!live.length) return [];
  const first = Math.min(...live.map((w) => w.month));
  const lag = d.rollout.activationLagMonths;
  const row = (key: string, label: string, kind: StagedRow['kind'], t?: RolloutTimingDraft): StagedRow[] => {
    if (!t || isDefaultTiming(t)) return [];
    const orderMonth = Math.max(0, first - t.leadMonths);
    return [{ key, label, kind, timing: t, orderMonth, liveMonth: orderMonth + (t.lagMonths ?? lag), orders: t.mode === 'FIRST' ? 1 : live.length }];
  };
  return [
    ...d.lines.flatMap((l, i) => (l.quantity > 0 ? row(l.key ?? `line-${i}`, l.description, 'Hardware', l.timing) : [])),
    ...d.services.flatMap((sv) => (sv.quantity > 0 && !sv.tbc ? row(sv.key, sv.description, 'Service', sv.timing) : [])),
    ...(hasSubscription(d) ? row('subscription', d.subscription.label, 'Subscription', d.subscription.timing) : []),
  ];
}

/** A rental with its all-in subscription switched on and counting units. */
export function hasSubscription(d: ScenarioDraft): boolean {
  return d.type === 'RENTAL' && d.subscription.enabled && d.subscription.quantity > 0;
}

export interface RolloutComparison {
  phased: Pick<ScenarioResult, 'peakCashRequirement' | 'peakCashMonth' | 'npv' | 'irr' | 'paybackMonth' | 'horizonMonths'>;
  allAtOnce: RolloutComparison['phased'];
}

/** The same scenario with and without its rollout — what phasing does to cash, NPV and payback. */
export function compareRollout(d: ScenarioDraft): RolloutComparison | null {
  if (!d.rollout.enabled || !d.rollout.waves.length) return null;
  const pick = (r: ScenarioResult) => ({ peakCashRequirement: r.peakCashRequirement, peakCashMonth: r.peakCashMonth, npv: r.npv, irr: r.irr, paybackMonth: r.paybackMonth, horizonMonths: r.horizonMonths });
  try {
    return { phased: pick(runScenario(toEngineInput(d))), allAtOnce: pick(runScenario(toEngineInput({ ...d, rollout: { ...d.rollout, enabled: false } }))) };
  } catch {
    return null;
  }
}

/** Starting points for the waves. */
export function rolloutPreset(kind: 'PILOT_WAVES' | 'EVEN', opts: { months?: number; waves?: number } = {}): RolloutDraft['waves'] {
  if (kind === 'PILOT_WAVES') {
    // Survey and design, a small pilot, then regional waves — the shape of a typical national programme.
    return [
      { label: 'Pilot', month: 2, pct: 5 },
      { label: 'Wave 1', month: 6, pct: 30 },
      { label: 'Wave 2', month: 10, pct: 35 },
      { label: 'Wave 3', month: 14, pct: 30 },
    ];
  }
  const n = Math.max(1, Math.min(24, Math.round(opts.waves ?? 4)));
  const span = Math.max(0, Math.round(opts.months ?? 12));
  const base = Math.floor((100 / n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => ({ label: `Wave ${i + 1}`, month: n === 1 ? 0 : Math.round((span * i) / (n - 1)), pct: i === n - 1 ? round2(100 - base * (n - 1)) : base }));
}
