import { describe, expect, it } from 'vitest';
import { runScenario } from '@/lib/engine';
import { lineFromProduct, newScenarioDraft, toEngineInput } from './scenario';
import { applySensitivity, cashFlowCsv, NO_SENSITIVITY, seriesColours } from './sensitivity';

const product = { id: 'p1', name: 'Tracker Pro', sku: 'GM-TRK-PRO', unitCost: 1000, defaultSalePrice: 1500, defaultMonthlyFee: 50, defaultPlatformFee: 300 };
const draft = newScenarioDraft('s1', 'RENTAL', { discountRatePct: 0, escalationPct: 0, platformFeeAnnual: 300 }, { lines: [lineFromProduct(product, 100)] });

describe('sensitivity', () => {
  it('no adjustment returns the scenario unchanged', () => {
    expect(applySensitivity(draft, NO_SENSITIVITY)).toBe(draft);
  });
  it('scales quantity (whole units), fee and cost', () => {
    const d = applySensitivity(draft, { quantityPct: 15, monthlyFeePct: -10, costPct: 20 });
    expect(d.lines[0]).toMatchObject({ quantity: 115, monthlyFee: 45, unitCost: 1200 });
    expect(draft.lines[0]!.quantity).toBe(100); // original untouched
    const r = runScenario(toEngineInput(d));
    expect(r.mrr).toBeCloseTo(115 * 45, 9);
    expect(r.peakCashRequirement).toBeCloseTo(115 * 1200, 6);
  });
  it('never goes below zero units', () => {
    expect(applySensitivity(draft, { quantityPct: -150, monthlyFeePct: 0, costPct: 0 }).lines[0]!.quantity).toBe(0);
  });
});

describe('series colours and CSV', () => {
  it('fixed order: sales orange, others blue → aqua → violet → magenta, then grey (never cycled)', () => {
    expect(seriesColours(['RENTAL', 'SALE', 'RENTAL'])).toEqual(['var(--series-annuity)', 'var(--series-hardware)', 'var(--series-3)']);
    expect(seriesColours(['RENTAL', 'RENTAL', 'RENTAL', 'RENTAL', 'RENTAL', 'SALE', 'SALE']).slice(4)).toEqual(['var(--series-other)', 'var(--series-hardware)', 'var(--series-other)']);
  });
  it('exports outflows as negatives with a header', () => {
    const r = runScenario(toEngineInput(draft));
    const csv = cashFlowCsv('Rental, 36m', r.months).split('\n');
    expect(csv[0]).toBe('"Rental, 36m — cash flow (ZAR excl. VAT)"');
    expect(csv[2]).toBe('0,0.00,0.00,-100000.00,0.00,0.00,0.00,-100000.00,-100000.00');
    expect(csv).toHaveLength(2 + 37);
  });
});
