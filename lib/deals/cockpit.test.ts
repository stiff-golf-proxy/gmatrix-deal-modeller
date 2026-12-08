import { describe, expect, it } from 'vitest';
import { runScenario, type ScenarioResult } from '@/lib/engine';
import { applyEdit, costRecoveryFee, defaultStructure, pickPair, rentalFeeOf, saleMarginOf, salePriceOf, sliderRanges, unitsOf, verdict, winners, withRentalFee, withSaleMargin, withSalePrice, withUnits } from './cockpit';
import { formatRand } from '@/lib/format';
import { lineFromProduct, newScenarioDraft, toEngineInput, type ScenarioDraft } from './scenario';
import { resolveDraft } from './worksheet';

const tracker = { id: 'p1', name: 'Tracker', sku: 'T', unitCost: 1800, defaultSalePrice: 3000, defaultMonthlyFee: 150, defaultPlatformFee: 300 };
const gateway = { id: 'p2', name: 'Gateway', sku: 'G', unitCost: 6000, defaultSalePrice: 10000, defaultMonthlyFee: 400, defaultPlatformFee: 300 };
const defaults = { discountRatePct: 12, escalationPct: 0, platformFeeAnnual: 300 };

const rental = () => resolveDraft(newScenarioDraft('r', 'RENTAL', defaults, { lines: [{ ...lineFromProduct(tracker, 100), key: 'a' }, { ...lineFromProduct(gateway, 4), key: 'b' }] }));
const sale = () => resolveDraft(newScenarioDraft('s', 'SALE', defaults, { lines: [{ ...lineFromProduct(tracker, 100), key: 'a' }, { ...lineFromProduct(gateway, 4), key: 'b' }] }));
const run = (d: ScenarioDraft) => runScenario(toEngineInput(d));

describe('cockpit controls', () => {
  it('reads units, fees and prices as unit-weighted averages', () => {
    const r = rental();
    expect(unitsOf(r)).toBe(104);
    expect(rentalFeeOf(r)).toBeCloseTo((150 * 100 + 400 * 4) / 104, 6);
    expect(salePriceOf(sale())).toBeCloseTo((3000 * 100 + 10000 * 4) / 104, 6);
    expect(saleMarginOf(sale())).toBeCloseTo(1 - (1800 * 100 + 6000 * 4) / (3000 * 100 + 10000 * 4), 6);
  });

  it('scales quantities in proportion and keeps the mix', () => {
    const r = withUnits(rental(), 208);
    expect(r.lines.map((l) => l.quantity)).toEqual([200, 8]);
    expect(withUnits(rental(), 0).lines.map((l) => l.quantity)).toEqual([0, 0]);
  });

  it('moves a sizing driver when the lines follow it', () => {
    const base = rental();
    const d = resolveDraft({ ...base, worksheet: { ...base.worksheet, drivers: [{ key: 'sites', label: 'Sites', value: 50 }] }, lines: base.lines.map((l, i) => (i === 0 ? { ...l, qty: { mode: 'DRIVER' as const, driver: 'sites', per: 2 } } : l)) });
    expect(d.lines[0]!.quantity).toBe(100);
    const up = withUnits(d, 208);
    expect(up.worksheet.drivers[0]!.value).toBe(100);
    expect(up.lines[0]!.quantity).toBe(200);
  });

  it('sets the rental fee in proportion across lines, or the subscription rate', () => {
    const r = withRentalFee(rental(), rentalFeeOf(rental()) * 2);
    expect(r.lines.map((l) => l.monthlyFee)).toEqual([300, 800]);
    const sub = { ...rental(), subscription: { ...rental().subscription, enabled: true, quantity: 100, monthlyRate: 200 } };
    expect(rentalFeeOf(sub)).toBe(200);
    expect(withRentalFee(sub, 250).subscription.monthlyRate).toBe(250);
  });

  it('sets the sale price directly or from a target margin', () => {
    const p = withSalePrice(sale(), salePriceOf(sale()) * 1.1);
    expect(p.lines[0]!.unitSalePrice).toBeCloseTo(3300, 6);
    expect(p.lines.every((l) => l.price?.mode === 'MANUAL')).toBe(true);
    const m = withSaleMargin(sale(), 50);
    expect(m.lines.map((l) => l.unitSalePrice)).toEqual([3600, 12000]);
    expect(saleMarginOf(m)).toBeCloseTo(0.5, 6);
  });
});

describe('slider ranges', () => {
  it('quantity runs from 1 to max(500, 3 × current)', () => {
    expect(sliderRanges(rental()).quantity).toEqual({ min: 1, max: 500, step: 1 });
    expect(sliderRanges(withUnits(rental(), 400)).quantity.max).toBe(1200);
  });

  it('rental fee runs from cost recovery to three times it', () => {
    const r = rental();
    const rec = costRecoveryFee(r);
    expect(rec).toBeCloseTo((1800 * 100 + 6000 * 4) / 104 / 36, 6);
    const range = sliderRanges(r).rentalFee;
    expect(range.min).toBeLessThanOrEqual(rec);
    expect(range.max).toBeGreaterThanOrEqual(rec * 3);
    expect(range.max - range.min).toBeLessThan(rec * 3);
  });

  it('always includes the current value, even outside the usual range', () => {
    const cheap = withRentalFee(rental(), 1);
    expect(sliderRanges(cheap).rentalFee.min).toBeLessThanOrEqual(1);
    const pricey = withRentalFee(rental(), 5000);
    expect(sliderRanges(pricey).rentalFee.max).toBeGreaterThanOrEqual(5000);
    expect(sliderRanges(withSaleMargin(sale(), 85)).saleMarginPct.max).toBeGreaterThanOrEqual(85);
  });

  it('sale price runs from cost (0% margin) to the 70%-margin price', () => {
    const range = sliderRanges(sale()).salePrice;
    expect(range.min).toBeLessThanOrEqual((1800 * 100 + 6000 * 4) / 104);
    expect(range.max).toBeGreaterThanOrEqual((1800 * 100 + 6000 * 4) / 104 / 0.3);
  });
});

describe('linked sale and rental', () => {
  it('a shared input (quantity) changes both scenarios and both results', () => {
    const drafts = [sale(), rental()];
    const before = drafts.map(run);
    const { drafts: out, changed } = applyEdit(drafts, 'r', (d) => withUnits(d, 208), 's');
    expect(changed).toEqual(['r', 's']);
    expect(out.map(unitsOf)).toEqual([208, 208]);
    const after = out.map(run);
    expect(after[0]!.revenue.hardware).toBeGreaterThan(before[0]!.revenue.hardware);
    expect(after[1]!.mrr).toBeGreaterThan(before[1]!.mrr);
    // The sale keeps its own prices.
    expect(out[0]!.lines[0]!.unitSalePrice).toBe(3000);
  });

  it('moving the rental fee changes the rental card and its chart line, not the sale', () => {
    const drafts = [sale(), rental()];
    const [s0, r0] = drafts.map(run) as [ScenarioResult, ScenarioResult];
    const { drafts: out, changed } = applyEdit(drafts, 'r', (d) => withRentalFee(d, rentalFeeOf(d) + 20), 's');
    expect(changed).toEqual(['r']);
    const [s1, r1] = out.map(run) as [ScenarioResult, ScenarioResult];
    expect(r1.mrr).toBeCloseTo(r0.mrr + 20 * 104, 6);
    expect(r1.grossProfit.total).toBeGreaterThan(r0.grossProfit.total);
    expect(r1.months.at(-1)!.cumulative).toBeGreaterThan(r0.months.at(-1)!.cumulative);
    expect(s1.npv).toBe(s0.npv);
  });

  it('without a partner only the target changes', () => {
    const { drafts: out, changed } = applyEdit([sale(), rental()], 'r', (d) => withUnits(d, 52));
    expect(changed).toEqual(['r']);
    expect(out.map(unitsOf)).toEqual([104, 52]);
  });

  it('a new line on one side arrives on the other with its prices', () => {
    const extra = { ...lineFromProduct({ ...tracker, id: 'p3', name: 'Sensor' }, 10), key: 'c' };
    const { drafts: out } = applyEdit([sale(), rental()], 'r', (d) => ({ lines: [...d.lines, extra] }), 's');
    expect(out[0]!.lines.map((l) => l.key)).toEqual(['a', 'b', 'c']);
    expect(out[0]!.lines[2]!.unitSalePrice).toBe(3000);
  });

  it('picks the ★ scenario for its slot and opens on Both when there is a pair', () => {
    const r2 = { ...rental(), id: 'r2' };
    expect(pickPair([sale(), rental(), r2], 'r2').rental?.id).toBe('r2');
    expect(pickPair([sale(), rental(), r2], 's').rental?.id).toBe('r');
    expect(defaultStructure([sale(), rental()], 's')).toBe('BOTH');
    expect(defaultStructure([rental()], 'r')).toBe('RENTAL');
  });
});

describe('verdict and winners', () => {
  const s = run(sale());
  const r = run(withRentalFee(rental(), 260));

  it('says which earns more, the cash difference and the payback', () => {
    const v = verdict({ type: 'SALE', result: s }, { type: 'RENTAL', result: r });
    const diff = Math.abs(r.grossProfit.total - s.grossProfit.total);
    const winner = r.grossProfit.total > s.grossProfit.total ? 'Rental' : 'Sale';
    expect(v.startsWith(`${winner} earns`)).toBe(true);
    expect(v).toContain(`over 36 months`);
    expect(v).toContain(`${formatRand(diff)} more`);
    expect(v.endsWith('.')).toBe(true);
  });

  it('uses “but” when the winner needs more cash, and names its payback', () => {
    const v = verdict({ type: 'RENTAL', result: r }, { type: 'SALE', result: s });
    if (r.grossProfit.total > s.grossProfit.total && r.peakCashRequirement > s.peakCashRequirement + 1000) {
      expect(v).toMatch(/^Rental earns R.+ more over 36 months, but needs R.+ more cash up front and (pays back in month \d+|doesn’t pay back within \d+ months)\.$/);
    }
  });

  it('reads correctly for a single structure, including a loss', () => {
    expect(verdict({ type: 'SALE', result: s })).toMatch(/^Sale earns R.+ gross profit \(\d+% margin\) over 36 months, .+\.$/);
    const loss = run(withRentalFee(rental(), 1));
    expect(verdict(null, { type: 'RENTAL', result: loss })).toMatch(/^Rental loses R/);
  });

  it('calls a near tie “about the same”', () => {
    expect(verdict({ type: 'SALE', result: s }, { type: 'RENTAL', result: s })).toBe('Sale and rental earn about the same over 36 months and need about the same cash.');
  });

  it('picks a winner per row: higher profit, lower cash need, earlier payback', () => {
    const w = winners(s, r);
    expect(w.peakCash).toBe(s.peakCashRequirement < r.peakCashRequirement ? 'SALE' : 'RENTAL');
    expect(w.grossProfit).toBe(s.grossProfit.total > r.grossProfit.total ? 'SALE' : 'RENTAL');
    expect(winners(s, s)).toEqual({});
    expect(winners(s, null)).toEqual({});
  });
});
