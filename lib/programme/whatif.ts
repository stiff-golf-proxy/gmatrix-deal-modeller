import { resolveCost, resolvePrice } from './engine';
import type { Override, ProgrammeInput, Stream, UnitRentalStream, UnitSaleStream } from './schema';

/**
 * Live "what if" adjustments on top of an opportunity model: volume, timing, sale vs rental, prices,
 * costs, renewals and which streams are in. Pure, so the page can rerun the model on every slider
 * move, and convertible to case overrides so a useful combination can be kept.
 */
export type Supply = 'AS_MODELLED' | 'SALE' | 'RENTAL' | 'MIX';

export interface WhatIf {
  /** 100 = as modelled. Scales the rollout (phase units and the rollout driver). */
  volumePct: number;
  /** Moves the rollout and stream deployment timing; negative is sooner. */
  shiftMonths: number;
  supply: Supply;
  /** With MIX: share of units rented. */
  rentalSharePct: number;
  /** Term for every rental stream; null keeps each stream's own. */
  rentalTermMonths: number | null;
  /** Monthly rent by rental stream key (existing or generated); missing keeps the default. */
  rent: Record<string, number>;
  /** Price change in % by stream key (−50…+100). */
  price: Record<string, number>;
  /** Cost change in % by stream key. */
  cost: Record<string, number>;
  /** Stream on/off by key; missing keeps the stream's own setting. */
  enabled: Record<string, boolean>;
  /** Renewal rate for evergreen per-unit services; null keeps each stream's own. */
  renewalPct: number | null;
}

export const NO_CHANGE: WhatIf = { volumePct: 100, shiftMonths: 0, supply: 'AS_MODELLED', rentalSharePct: 50, rentalTermMonths: null, rent: {}, price: {}, cost: {}, enabled: {}, renewalPct: null };

export const isUnchanged = (w: WhatIf) => JSON.stringify(w) === JSON.stringify(NO_CHANGE);

/** Rent that recovers the sale price over the term with a 30% premium for funding and risk. */
export const RENT_PREMIUM = 1.3;
export const defaultRent = (salePrice: number, termMonths: number) => Math.max(1, Math.round((salePrice * RENT_PREMIUM) / Math.max(1, termMonths)));
export const defaultSalePrice = (monthlyRent: number, termMonths: number) => Math.round((monthlyRent * termMonths) / RENT_PREMIUM);

const RENT_SUFFIX = '-rent';
const SALE_SUFFIX = '-buy';
export const DEFAULT_TERM = 36;

const isMainHardware = (s: Stream): s is UnitSaleStream | UnitRentalStream => (s.type === 'UNIT_SALE' || s.type === 'UNIT_RENTAL') && s.qty.basis === 'ROLLOUT';

/** How the model supplies its main hardware today, and so which supply switch makes sense. */
export function supplyShape(p: ProgrammeInput): 'SALE_ONLY' | 'RENTAL_ONLY' | 'BOTH' | 'NONE' {
  // A route counts if the model has it, even at 0% share today (aMadlozi's buy option).
  const main = p.streams.filter((s) => isMainHardware(s) && s.enabled);
  const sale = main.some((s) => s.type === 'UNIT_SALE');
  const rent = main.some((s) => s.type === 'UNIT_RENTAL');
  if (sale && rent) return 'BOTH';
  if (sale) return 'SALE_ONLY';
  if (rent) return 'RENTAL_ONLY';
  return 'NONE';
}

/** Share of the main hardware that is rented today (for the MIX slider's starting point). */
export function currentRentalShare(p: ProgrammeInput): number {
  const main = p.streams.filter((s) => isMainHardware(s) && s.enabled);
  const rent = main.filter((s) => s.type === 'UNIT_RENTAL').reduce((a, s) => a + s.sharePct, 0);
  const sale = main.filter((s) => s.type === 'UNIT_SALE').reduce((a, s) => a + s.sharePct, 0);
  return rent + sale > 0 ? Math.round((rent / (rent + sale)) * 100) : 0;
}

const clampMonth = (m: number, horizon: number) => Math.min(horizon, Math.max(1, m));

export function applyWhatIf(p: ProgrammeInput, w: WhatIf): ProgrammeInput {
  if (isUnchanged(w)) return p;
  let streams: Stream[] = p.streams.map((s) => (w.enabled[s.key] === undefined ? s : { ...s, enabled: w.enabled[s.key]! }));

  // Sale vs rental on the main (rollout) hardware.
  if (w.supply !== 'AS_MODELLED') {
    const rentShare = w.supply === 'SALE' ? 0 : w.supply === 'RENTAL' ? 100 : Math.min(100, Math.max(0, w.rentalSharePct));
    const shape = supplyShape({ ...p, streams });
    const out: Stream[] = [];
    for (const s of streams) {
      if (!isMainHardware(s) || !s.enabled) {
        out.push(s);
        continue;
      }
      if (shape === 'BOTH') {
        out.push({ ...s, sharePct: s.type === 'UNIT_RENTAL' ? rentShare : 100 - rentShare });
        continue;
      }
      if (s.type === 'UNIT_SALE') {
        // Sale-only model: add a rented twin of each main device.
        const cost = resolveCost(s, p);
        const price = resolvePrice(s, cost, p);
        const term = w.rentalTermMonths ?? DEFAULT_TERM;
        out.push({ ...s, sharePct: (s.sharePct * (100 - rentShare)) / 100 });
        if (rentShare > 0)
          out.push({
            key: `${s.key}${RENT_SUFFIX}`.slice(0, 40),
            label: `${s.label} — rented`.slice(0, 100),
            group: s.group,
            enabled: true,
            billing: s.billing,
            type: 'UNIT_RENTAL',
            qty: s.qty,
            sharePct: (s.sharePct * rentShare) / 100,
            unitCost: s.unitCost,
            costUsd: s.costUsd,
            landed: s.landed,
            costStatus: s.costStatus,
            monthlyRent: defaultRent(price, term),
            priceStatus: 'ASSUMED',
            termMonths: term,
            badDebtPct: 0,
            warrantyPctPerYear: 0,
            note: `What-if: rented instead of sold. Default rent recovers the R${Math.round(price)} sale price over the term plus ${Math.round((RENT_PREMIUM - 1) * 100)}%.`,
          });
        continue;
      }
      // Rental-only model: add a bought twin.
      out.push({ ...s, sharePct: (s.sharePct * rentShare) / 100 });
      if (rentShare < 100)
        out.push({
          key: `${s.key}${SALE_SUFFIX}`.slice(0, 40),
          label: `${s.label} — bought`.slice(0, 100),
          group: s.group,
          enabled: true,
          billing: s.billing,
          type: 'UNIT_SALE',
          qty: s.qty,
          sharePct: (s.sharePct * (100 - rentShare)) / 100,
          unitCost: s.unitCost,
          costUsd: s.costUsd,
          landed: s.landed,
          costStatus: s.costStatus,
          unitPrice: defaultSalePrice(s.monthlyRent, s.termMonths),
          marginPct: null,
          priceStatus: 'ASSUMED',
          customerTerms: [{ offset: 0, pct: 100 }],
          supplierTerms: [{ offset: 0, pct: 100 }],
          note: 'What-if: bought instead of rented.',
        });
    }
    streams = out;
  }

  streams = streams.map((s): Stream => {
    let n: Stream = s;
    if (n.type === 'UNIT_RENTAL') {
      if (w.rentalTermMonths !== null) n = { ...n, termMonths: w.rentalTermMonths };
      if (w.rent[n.key] !== undefined) n = { ...n, monthlyRent: Math.max(0, w.rent[n.key]!) };
    }
    if (n.type === 'UNIT_RECURRING' && n.openEnded && w.renewalPct !== null) n = { ...n, renewalPct: w.renewalPct };
    const pc = w.price[n.key];
    const cc = w.cost[n.key];
    if (pc || cc) {
      // Hold the price where it is before moving cost, so a cost change shows up in margin.
      if (n.type === 'UNIT_SALE' || n.type === 'UNIT_RECURRING') n = { ...n, unitPrice: resolvePrice(n, resolveCost(n, p), p), marginPct: null };
      if (pc) {
        const k = 1 + pc / 100;
        if (n.type === 'PROJECT') n = { ...n, price: n.price * k };
        else if (n.type === 'FIXED_RECURRING') n = { ...n, monthlyPrice: n.monthlyPrice * k };
        else if (n.type === 'UNIT_RENTAL') n = { ...n, monthlyRent: n.monthlyRent * k };
        else n = { ...n, unitPrice: n.unitPrice * k };
      }
      if (cc) {
        const k = 1 + cc / 100;
        if (n.type === 'PROJECT') n = { ...n, cost: n.cost * k };
        else if (n.type === 'FIXED_RECURRING') n = { ...n, monthlyCost: n.monthlyCost * k };
        else n = { ...n, unitCost: n.unitCost * k, costUsd: n.costUsd === undefined ? undefined : n.costUsd * k };
      }
    }
    if (w.shiftMonths && n.type !== 'PROJECT' && n.type !== 'FIXED_RECURRING' && n.qty.timing)
      n = { ...n, qty: { ...n.qty, timing: { startMonth: clampMonth(n.qty.timing.startMonth + w.shiftMonths, p.horizonMonths), endMonth: clampMonth(n.qty.timing.endMonth + w.shiftMonths, p.horizonMonths) } } };
    if (w.shiftMonths && n.type === 'FIXED_RECURRING') n = { ...n, startMonth: clampMonth(n.startMonth + w.shiftMonths, p.horizonMonths) };
    return n;
  });

  const k = w.volumePct / 100;
  return {
    ...p,
    streams,
    drivers: k === 1 ? p.drivers : p.drivers.map((d) => (d.key === p.rollout.driver ? { ...d, value: d.value * k } : d)),
    rollout: {
      ...p.rollout,
      phases: p.rollout.phases.map((ph) => ({
        ...ph,
        units: ph.units === undefined ? undefined : ph.units * k,
        startMonth: clampMonth(ph.startMonth + w.shiftMonths, p.horizonMonths),
        endMonth: clampMonth(ph.endMonth + w.shiftMonths, p.horizonMonths),
      })),
    },
  };
}

/**
 * Overrides that turn `base` into `adjusted`, field by field where possible so the case still
 * follows later edits to the base. A stream that only exists in `adjusted` replaces the stream list.
 */
export function overridesBetween(base: ProgrammeInput, adjusted: ProgrammeInput): Override[] {
  const out: Override[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const baseKeys = new Set(base.streams.map((s) => s.key));
  const added = adjusted.streams.some((s) => !baseKeys.has(s.key)) || adjusted.streams.length !== base.streams.length;
  if (added) out.push({ path: 'streams', value: adjusted.streams });
  else
    for (const s of adjusted.streams) {
      const b = base.streams.find((x) => x.key === s.key)!;
      for (const [field, v] of Object.entries(s)) if (!same((b as Record<string, unknown>)[field], v)) out.push({ path: `streams.${s.key}.${field}`, value: v });
    }
  adjusted.rollout.phases.forEach((ph, i) => {
    const b = base.rollout.phases[i];
    for (const [field, v] of Object.entries(ph)) if (!b || !same((b as Record<string, unknown>)[field], v)) out.push({ path: `rollout.phases.${i}.${field}`, value: v });
  });
  for (const d of adjusted.drivers) {
    const b = base.drivers.find((x) => x.key === d.key);
    if (b && b.value !== d.value) out.push({ path: `drivers.${d.key}.value`, value: d.value });
  }
  for (const f of ['fundingRatePct', 'discountRatePct', 'fxRate', 'horizonMonths'] as const) if (base[f] !== adjusted[f]) out.push({ path: f, value: adjusted[f] });
  if (out.length > 40) {
    // Too many to keep field by field: store the changed sections whole.
    const whole: Override[] = [{ path: 'streams', value: adjusted.streams }];
    if (!same(base.rollout, adjusted.rollout)) whole.push({ path: 'rollout', value: adjusted.rollout });
    if (!same(base.drivers, adjusted.drivers)) whole.push({ path: 'drivers', value: adjusted.drivers });
    return whole;
  }
  return out;
}

export interface WhatIfChange {
  id: string;
  /** Plain words, e.g. "Rented, not sold" or "Volume +25%". */
  label: string;
  /** Applying this to the current what-if undoes just this change. */
  undo: (w: WhatIf) => WhatIf;
}

const pctText = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}%`;
const months = (n: number) => `${n} month${n === 1 ? '' : 's'}`;
const rand = (n: number) => `R${Math.round(n).toLocaleString('en-ZA').replace(/,/g, ' ')}`;

/** Each change in a what-if, in plain words, with a way to undo it alone. */
export function describeChanges(p: ProgrammeInput, w: WhatIf): WhatIfChange[] {
  const label = (key: string) => p.streams.find((s) => s.key === key)?.label ?? key.replace(/-(rent|buy)$/, '');
  const out: WhatIfChange[] = [];
  if (w.supply !== 'AS_MODELLED')
    out.push({
      id: 'supply',
      label: w.supply === 'SALE' ? 'Sold, not rented' : w.supply === 'RENTAL' ? 'Rented, not sold' : `${w.rentalSharePct}% rented, ${100 - w.rentalSharePct}% bought`,
      undo: (x) => ({ ...x, supply: 'AS_MODELLED', rent: Object.fromEntries(Object.entries(x.rent).filter(([k]) => !k.endsWith(RENT_SUFFIX))) }),
    });
  if (w.rentalTermMonths !== null) out.push({ id: 'term', label: `${months(w.rentalTermMonths)} rental term`, undo: (x) => ({ ...x, rentalTermMonths: null }) });
  for (const [key, v] of Object.entries(w.rent)) out.push({ id: `rent:${key}`, label: `Rent ${rand(v)} a month`, undo: (x) => ({ ...x, rent: Object.fromEntries(Object.entries(x.rent).filter(([k]) => k !== key)) }) });
  if (w.volumePct !== 100) out.push({ id: 'volume', label: `Volume ${pctText(w.volumePct - 100)}`, undo: (x) => ({ ...x, volumePct: 100 }) });
  if (w.shiftMonths !== 0) out.push({ id: 'shift', label: w.shiftMonths > 0 ? `Starts ${months(w.shiftMonths)} later` : `Starts ${months(-w.shiftMonths)} sooner`, undo: (x) => ({ ...x, shiftMonths: 0 }) });
  if (w.renewalPct !== null) out.push({ id: 'renewal', label: `Renewals ${w.renewalPct}%`, undo: (x) => ({ ...x, renewalPct: null }) });
  for (const [key, v] of Object.entries(w.price)) if (v) out.push({ id: `price:${key}`, label: `${label(key)}: price ${pctText(v)}`, undo: (x) => ({ ...x, price: Object.fromEntries(Object.entries(x.price).filter(([k]) => k !== key)) }) });
  for (const [key, v] of Object.entries(w.cost)) if (v) out.push({ id: `cost:${key}`, label: `${label(key)}: cost ${pctText(v)}`, undo: (x) => ({ ...x, cost: Object.fromEntries(Object.entries(x.cost).filter(([k]) => k !== key)) }) });
  for (const [key, on] of Object.entries(w.enabled)) {
    const s = p.streams.find((x) => x.key === key);
    if (s && s.enabled !== on) out.push({ id: `on:${key}`, label: `${on ? 'Added' : 'Dropped'}: ${s.label}`, undo: (x) => ({ ...x, enabled: Object.fromEntries(Object.entries(x.enabled).filter(([k]) => k !== key)) }) });
  }
  return out;
}
