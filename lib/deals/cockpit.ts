/**
 * Deal Cockpit: the pure logic behind the one-screen deal view (components/deals/cockpit). Reads and
 * writes the headline controls (quantity, rental fee, sale price or margin) on a scenario draft,
 * derives slider ranges from the deal's own numbers, keeps a linked sale and rental in step, and
 * writes the plain-English verdict. Every figure still comes from the engine; nothing here calculates
 * a result.
 */

import type { ScenarioResult } from '@/lib/engine';
import { formatMonths, formatPercent, formatRand } from '@/lib/format';
import { autoScenarioName, type LineDraft, type ScenarioDraft } from './scenario';
import { resolveDraft } from './worksheet';

export type Structure = 'SALE' | 'RENTAL' | 'BOTH' | 'CUSTOM';

// ── Reading the headline controls ──

/** Hardware units on the deal: every line's quantity. */
export function unitsOf(d: ScenarioDraft): number {
  return d.lines.reduce((s, l) => s + l.quantity, 0);
}

const weighted = (lines: LineDraft[], f: (l: LineDraft) => number) => {
  const q = lines.reduce((s, l) => s + l.quantity, 0);
  return q > 0 ? lines.reduce((s, l) => s + f(l) * l.quantity, 0) / q : lines.length ? lines.reduce((s, l) => s + f(l), 0) / lines.length : 0;
};

/** Average hardware cost per unit (landed, rand). */
export function unitCostOf(d: ScenarioDraft): number {
  return weighted(d.lines, (l) => l.unitCost);
}

/** Average sale price per hardware unit. */
export function salePriceOf(d: ScenarioDraft): number {
  return weighted(d.lines, (l) => l.unitSalePrice);
}

/** Hardware gross margin on the sale price, as a fraction (null when there is no price). */
export function saleMarginOf(d: ScenarioDraft): number | null {
  const p = salePriceOf(d);
  return p > 0 ? (p - unitCostOf(d)) / p : null;
}

/** True when the rental is priced through its subscription (one fee per counted unit). */
export const usesSubscription = (d: ScenarioDraft) => d.type === 'RENTAL' && d.subscription.enabled;

/** The rental's monthly fee per unit: the subscription rate, else the average line fee. */
export function rentalFeeOf(d: ScenarioDraft): number {
  return usesSubscription(d) ? d.subscription.monthlyRate : weighted(d.lines, (l) => l.monthlyFee);
}

/** The monthly fee that just pays back the hardware over the term (no profit, no other costs). */
export function costRecoveryFee(d: ScenarioDraft): number {
  if (d.termMonths <= 0) return 0;
  const hardware = d.lines.reduce((s, l) => s + l.unitCost * l.quantity, 0);
  const feeUnits = usesSubscription(d) ? d.subscription.quantity : unitsOf(d);
  return feeUnits > 0 ? hardware / feeUnits / d.termMonths : 0;
}

/** Margin of the rental fees over the hardware they pay for, across the term (fraction). */
export function rentalHardwareMargin(d: ScenarioDraft): number | null {
  const fee = rentalFeeOf(d);
  if (fee <= 0 || d.termMonths <= 0) return null;
  const earned = fee * d.termMonths;
  return (earned - costRecoveryFee(d) * d.termMonths) / earned;
}

// ── Writing them ──

/**
 * Set the deal's hardware units. Lines keep their mix (each scales by the same factor and rounds to
 * whole units); sizing drivers the lines follow scale too, so driver-based quantities move with it.
 */
export function withUnits(d: ScenarioDraft, target: number): ScenarioDraft {
  const n = Math.max(0, Math.round(target));
  const cur = unitsOf(d);
  if (!d.lines.length) return d;
  if (cur === 0) return resolveDraft({ ...d, lines: d.lines.map((l, i) => (i === 0 ? { ...l, quantity: n, qty: undefined } : l)) });
  const f = n / cur;
  const drivers = new Set(d.lines.flatMap((l) => (l.qty?.mode === 'DRIVER' ? [l.qty.driver] : [])));
  return resolveDraft({
    ...d,
    worksheet: { ...d.worksheet, drivers: d.worksheet.drivers.map((x) => (drivers.has(x.key) ? { ...x, value: Math.max(0, Math.round(x.value * f)) } : x)) },
    lines: d.lines.map((l) => (l.qty?.mode === 'DRIVER' ? l : { ...l, quantity: Math.max(0, Math.round(l.quantity * f)) })),
  });
}

/** Set the rental's monthly fee per unit: the subscription rate, or every line's fee in proportion. */
export function withRentalFee(d: ScenarioDraft, fee: number): ScenarioDraft {
  const v = Math.max(0, fee);
  if (usesSubscription(d)) return { ...d, subscription: { ...d.subscription, monthlyRate: v } };
  const cur = rentalFeeOf(d);
  return { ...d, lines: d.lines.map((l) => ({ ...l, monthlyFee: cur > 0 ? l.monthlyFee * (v / cur) : v })) };
}

/** Set the average sale price per unit; every line keeps its share and becomes manually priced. */
export function withSalePrice(d: ScenarioDraft, price: number): ScenarioDraft {
  const v = Math.max(0, price);
  const cur = salePriceOf(d);
  return { ...d, lines: d.lines.map((l) => ({ ...l, price: { mode: 'MANUAL' as const }, unitSalePrice: cur > 0 ? l.unitSalePrice * (v / cur) : v })) };
}

/** Price every line from a target hardware margin (%), using the worksheet's rounding. */
export function withSaleMargin(d: ScenarioDraft, marginPct: number): ScenarioDraft {
  const m = Math.min(95, Math.max(0, marginPct));
  return resolveDraft({ ...d, lines: d.lines.map((l) => ({ ...l, price: { mode: 'MARGIN' as const, marginPct: m } })) });
}

// ── Slider ranges ──

export interface Range {
  min: number;
  max: number;
  step: number;
}

/** A tidy step for a range: about 200 stops, on a round number. */
function niceStep(span: number, floor: number): number {
  const raw = span / 200;
  if (!(raw > 0)) return floor;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return Math.max(floor, (m < 2 ? 1 : m < 5 ? 2 : 5) * p);
}

const range = (min: number, max: number, floor: number): Range => {
  const step = niceStep(max - min, floor);
  return { min: Math.floor(min / step) * step, max: Math.ceil(Math.max(max, min + step) / step) * step, step };
};

/**
 * Slider ranges from the deal's own numbers. The number box beside each slider accepts values outside
 * these; the range always widens to include the current value.
 *  - Quantity: 1 to max(500, current × 3).
 *  - Rental fee: the cost-recovery fee over the term up to three times that.
 *  - Sale price: hardware cost (0% margin) up to the 70%-margin price. Margin: 0–70%.
 *  - Platform fee: 0 up to three times the current fee (at least R 1 200 a year).
 */
export function sliderRanges(d: ScenarioDraft) {
  const units = unitsOf(d);
  const recovery = costRecoveryFee(d);
  const fee = rentalFeeOf(d);
  const cost = unitCostOf(d);
  const price = salePriceOf(d);
  const margin = saleMarginOf(d);
  const feeLo = recovery > 0 ? Math.min(recovery, fee || recovery) : 0;
  const feeHi = Math.max(recovery > 0 ? recovery * 3 : 0, fee * 1.25, 100);
  const priceHi = Math.max(cost > 0 ? cost / 0.3 : 0, price * 1.25, 100);
  return {
    quantity: { min: 1, max: Math.max(500, units * 3), step: 1 },
    rentalFee: range(feeLo, feeHi, 1),
    salePrice: range(Math.min(cost, price || cost), priceHi, 1),
    saleMarginPct: { min: 0, max: Math.max(70, Math.ceil((margin ?? 0) * 100)), step: 1 },
    platformFee: range(0, Math.max(1200, d.platformFeeAnnual * 3), 10),
    escalationPct: { min: 0, max: Math.max(15, d.escalationPct), step: 0.5 },
    fundedPct: { min: 0, max: 100, step: 5 },
    interestPct: { min: 0, max: Math.max(30, d.funder.annualRatePct), step: 0.25 },
  } satisfies Record<string, Range>;
}

// ── Linked sale and rental ──

/**
 * Inputs a sale and a rental share when shown side by side: the hardware itself (products, quantities,
 * costs), installation and sizing. Term and escalation are set on both by the controls directly.
 */
function sharedSignature(d: ScenarioDraft): string {
  return JSON.stringify([
    d.lines.map((l) => [l.key, l.productId, l.description, l.quantity, l.unitCost, l.cost ?? null, l.qty ?? null]),
    d.installationFee,
    d.worksheet.drivers,
    d.worksheet.fxRate,
    d.worksheet.landedFactor,
  ]);
}

const sameLine = (a: LineDraft, b: LineDraft) => (a.key && b.key ? a.key === b.key : !!a.productId && a.productId === b.productId);

/**
 * Copy the shared inputs from one scenario onto its partner. The partner keeps its own prices (sale
 * price, monthly fee, price rule) on every line it already had; a new line arrives with the source's.
 */
export function syncShared(from: ScenarioDraft, to: ScenarioDraft): ScenarioDraft {
  const lines = from.lines.map(({ id: _id, ...fl }) => {
    const tl = to.lines.find((t) => sameLine(t, fl));
    return tl ? { ...fl, id: tl.id, unitSalePrice: tl.unitSalePrice, monthlyFee: tl.monthlyFee, price: tl.price } : fl;
  });
  const next = resolveDraft({
    ...to,
    lines,
    installationFee: from.installationFee,
    worksheet: { ...to.worksheet, drivers: from.worksheet.drivers, fxRate: from.worksheet.fxRate, landedFactor: from.worksheet.landedFactor },
  });
  return next.autoName ? { ...next, name: autoScenarioName(next) } : next;
}

export type Patch = Partial<ScenarioDraft> | ((d: ScenarioDraft) => Partial<ScenarioDraft> | ScenarioDraft);

/**
 * Apply one edit to scenario `targetId`, re-applying the worksheet rules. When `partnerId` is given
 * (Both side by side) and the edit touched a shared input, the partner follows. Returns the new list
 * and the ids that changed, so each can be autosaved.
 */
export function applyEdit(drafts: ScenarioDraft[], targetId: string, patch: Patch, partnerId?: string | null): { drafts: ScenarioDraft[]; changed: string[] } {
  const target = drafts.find((d) => d.id === targetId);
  if (!target) return { drafts, changed: [] };
  let next = resolveDraft({ ...target, ...(typeof patch === 'function' ? patch(target) : patch) });
  if (next.autoName) next = { ...next, name: autoScenarioName(next) };
  const changed = [targetId];
  let out = drafts.map((d) => (d.id === targetId ? next : d));
  const partner = partnerId && partnerId !== targetId ? drafts.find((d) => d.id === partnerId) : undefined;
  if (partner && sharedSignature(target) !== sharedSignature(next)) {
    const synced = syncShared(next, partner);
    out = out.map((d) => (d.id === partner.id ? synced : d));
    changed.push(partner.id);
  }
  return { drafts: out, changed };
}

/** The sale and rental the cockpit shows: the ★ scenario when it is that type, else the first of it. */
export function pickPair(drafts: ScenarioDraft[], selectedId: string): { sale: ScenarioDraft | null; rental: ScenarioDraft | null; custom: ScenarioDraft | null } {
  const pick = (t: ScenarioDraft['type']) => drafts.find((d) => d.id === selectedId && d.type === t) ?? drafts.find((d) => d.type === t) ?? null;
  return { sale: pick('SALE'), rental: pick('RENTAL'), custom: pick('CUSTOM') };
}

/** Which structure opens first: Both when the deal has a sale and a rental, else the ★ scenario's. */
export function defaultStructure(drafts: ScenarioDraft[], selectedId: string): Structure {
  const { sale, rental } = pickPair(drafts, selectedId);
  if (sale && rental) return 'BOTH';
  const sel = drafts.find((d) => d.id === selectedId) ?? drafts[0];
  return sel?.type ?? 'RENTAL';
}

// ── Comparing results ──

export type Better = 'high' | 'low';

export interface ComparedRow {
  key: 'headline' | 'grossProfit' | 'npv' | 'irr' | 'payback' | 'peakCash' | 'tcv';
  label: string;
  better: Better;
  /** Comparable number (payback "never" = Infinity, IRR n/a = null and never wins). */
  value: (r: ScenarioResult) => number | null;
}

export const COMPARED_ROWS: ComparedRow[] = [
  { key: 'grossProfit', label: 'Gross profit', better: 'high', value: (r) => r.grossProfit.total },
  { key: 'npv', label: 'NPV', better: 'high', value: (r) => r.npv },
  { key: 'irr', label: 'IRR', better: 'high', value: (r) => r.irr },
  { key: 'payback', label: 'Payback', better: 'low', value: (r) => r.paybackMonth ?? Number.POSITIVE_INFINITY },
  { key: 'peakCash', label: 'Peak cash need', better: 'low', value: (r) => r.peakCashRequirement },
  { key: 'tcv', label: 'Contract value', better: 'high', value: (r) => r.tcv },
];

/** Which side wins each row, or null on a tie or when a side has no comparable figure. */
export function winners(sale: ScenarioResult | null, rental: ScenarioResult | null): Partial<Record<ComparedRow['key'], 'SALE' | 'RENTAL'>> {
  const out: Partial<Record<ComparedRow['key'], 'SALE' | 'RENTAL'>> = {};
  if (!sale || !rental) return out;
  for (const row of COMPARED_ROWS) {
    const a = row.value(sale);
    const b = row.value(rental);
    if (a === null || b === null || Math.abs(a - b) < 0.5) continue;
    out[row.key] = (row.better === 'high' ? a > b : a < b) ? 'SALE' : 'RENTAL';
  }
  return out;
}

const NAME = { SALE: 'Sale', RENTAL: 'Rental', CUSTOM: 'Custom' } as const;
/** Differences under this are "about the same" in the verdict. */
const TIE = 1000;

function paybackPhrase(r: ScenarioResult): string {
  if (r.paybackMonth === null) return `doesn’t pay back within ${r.horizonMonths} months`;
  if (r.paybackMonth === 0) return 'is cash-positive from the start';
  return `pays back in month ${r.paybackMonth}`;
}

/**
 * One plain-English line from the results — computed, never written by AI. With both structures:
 * which earns more over the term, what that costs in cash up front, and when it pays back.
 */
export function verdict(a: { type: ScenarioDraft['type']; result: ScenarioResult } | null, b?: { type: ScenarioDraft['type']; result: ScenarioResult } | null): string {
  if (!a && !b) return '';
  if (!a || !b) {
    const { type, result: r } = (a ?? b)!;
    const gp = r.grossProfit.total;
    const earns = gp < 0 ? `loses ${formatRand(-gp)}` : `earns ${formatRand(gp)} gross profit (${formatPercent(r.grossMargin.total, 0)} margin)`;
    const cash = r.peakCashRequirement > 0 ? `needs ${formatRand(r.peakCashRequirement)} cash at its lowest point` : 'never needs cash up front';
    return `${NAME[type]} ${earns} over ${r.termMonths} months, ${cash} and ${paybackPhrase(r)}.`;
  }
  const term = Math.max(a.result.termMonths, b.result.termMonths);
  const diff = a.result.grossProfit.total - b.result.grossProfit.total;
  if (Math.abs(diff) < TIE) {
    const lessCash = a.result.peakCashRequirement < b.result.peakCashRequirement ? a : b;
    const cashGap = Math.abs(a.result.peakCashRequirement - b.result.peakCashRequirement);
    return cashGap < TIE
      ? `${NAME[a.type]} and ${NAME[b.type].toLowerCase()} earn about the same over ${term} months and need about the same cash.`
      : `${NAME[a.type]} and ${NAME[b.type].toLowerCase()} earn about the same over ${term} months; ${NAME[lessCash.type].toLowerCase()} needs ${formatRand(cashGap)} less cash up front.`;
  }
  const [win, lose] = diff > 0 ? [a, b] : [b, a];
  const cashGap = win.result.peakCashRequirement - lose.result.peakCashRequirement;
  const head = `${NAME[win.type]} earns ${formatRand(Math.abs(diff))} more over ${term} months`;
  if (cashGap >= TIE) return `${head}, but needs ${formatRand(cashGap)} more cash up front and ${paybackPhrase(win.result)}.`;
  if (cashGap <= -TIE) return `${head}, needs ${formatRand(-cashGap)} less cash up front and ${paybackPhrase(win.result)}.`;
  return `${head} for about the same cash up front, and ${paybackPhrase(win.result)}.`;
}

/** Payback in words for a result card. */
export const paybackText = (r: ScenarioResult) => (r.paybackMonth === null ? formatMonths(null) : r.paybackMonth === 0 ? 'Immediate' : `Month ${r.paybackMonth}`);
