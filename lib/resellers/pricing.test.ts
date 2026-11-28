import { describe, expect, it } from 'vitest';
import { applyResellerPrices, priceListInForce, type ResellerPrices } from './pricing';
import { fillMissingPrices, lineFromProduct, toEngineInput, newScenarioDraft } from '@/lib/deals/scenario';
import { runScenario } from '@/lib/engine';

const pro = { id: 'pro', name: 'Tracker Pro', sku: 'PRO', unitCost: 1850, defaultSalePrice: 3200, defaultMonthlyFee: 189, defaultPlatformFee: 300 };
const lite = { id: 'lite', name: 'Tracker Lite', sku: 'LITE', unitCost: 1100, defaultSalePrice: 1950, defaultMonthlyFee: 129, defaultPlatformFee: 300 };
const prices: ResellerPrices = { priceListId: 'pl', name: '2026', hardwareDiscountPct: 15, items: new Map([['pro', { wholesalePrice: 2600, monthlyServiceFee: 22, monthlyRentalFee: 155 }]]) };

describe('reseller pricing', () => {
  it('uses item prices first', () => {
    const p = applyResellerPrices(pro, prices);
    expect([p.defaultSalePrice, p.defaultMonthlyFee, p.defaultServiceFee]).toEqual([2600, 155, 22]);
  });
  it('falls back to list less discount for hardware only; fees from list', () => {
    const p = applyResellerPrices(lite, prices);
    expect(p.defaultSalePrice).toBeCloseTo(1657.5);
    expect(p.defaultMonthlyFee).toBe(129); // discount never applies to monthly fees
    expect(p.defaultServiceFee).toBe(25); // list platform fee 300 / 12
  });
  it('picks the price list in force', () => {
    const d = (s: string) => new Date(s);
    const lists = [
      { id: 'a', effectiveFrom: d('2025-01-01'), effectiveTo: d('2025-12-31') },
      { id: 'b', effectiveFrom: d('2026-01-01'), effectiveTo: null },
      { id: 'c', effectiveFrom: d('2027-01-01'), effectiveTo: null },
    ];
    expect(priceListInForce(lists, d('2026-11-28'))?.id).toBe('b');
    expect(priceListInForce(lists, d('2024-06-01'))).toBeNull();
  });
});

describe('reseller sale with monthly service fees', () => {
  const defaults = { discountRatePct: 12, escalationPct: 0, platformFeeAnnual: 300 };
  const rp = applyResellerPrices(pro, prices);
  it('bills the per-line service fee monthly as annuity, not the yearly platform fee', () => {
    const d = { ...newScenarioDraft('s', 'SALE', defaults, { lines: [lineFromProduct(rp, 10, 'SALE')] }), saleServiceFees: true, platformFeeAnnual: 0 };
    const r = runScenario(toEngineInput(d));
    expect(r.revenue.hardware).toBe(26_000);
    expect(r.revenue.annuity).toBe(22 * 10 * 36);
    expect(r.mrr).toBe(220);
    expect(r.months[1]!.inflowAnnuity).toBe(220);
  });
  it('a direct sale still ignores line monthly fees', () => {
    const d = newScenarioDraft('s', 'SALE', defaults, { lines: [{ ...lineFromProduct(pro, 10), monthlyFee: 189 }] });
    const r = runScenario(toEngineInput(d));
    expect(r.revenue.annuity).toBe(300 * 10 * 3);
  });
  it('switching structure swaps the rental rate and the service fee when they were pre-filled', () => {
    const rental = [lineFromProduct(rp, 5, 'RENTAL')];
    expect(rental[0]!.monthlyFee).toBe(155);
    const sale = fillMissingPrices(rental, 'SALE', [rp]);
    expect(sale[0]!.monthlyFee).toBe(22);
    expect(fillMissingPrices(sale, 'RENTAL', [rp])[0]!.monthlyFee).toBe(155);
    const typed = fillMissingPrices([{ ...rental[0]!, monthlyFee: 170 }], 'SALE', [rp]);
    expect(typed[0]!.monthlyFee).toBe(170); // a fee the user typed is kept
  });
});
