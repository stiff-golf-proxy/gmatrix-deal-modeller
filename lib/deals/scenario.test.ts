import { describe, expect, it } from 'vitest';
import { runScenario } from '@/lib/engine';
import { autoScenarioName, fillMissingPrices, lineFromProduct, newScenarioDraft, scenarioDraftSchema, toEngineInput } from './scenario';

const product = { id: 'p1', name: 'Tracker Pro', sku: 'GM-TRK-PRO', unitCost: 1850, defaultSalePrice: 3200, defaultMonthlyFee: 189, defaultPlatformFee: 300 };
const defaults = { discountRatePct: 12, escalationPct: 6, platformFeeAnnual: 300 };

describe('scenario drafts', () => {
  it('names scenarios automatically', () => {
    expect(autoScenarioName({ type: 'RENTAL', termMonths: 24, fundingType: 'OWN_CASH' })).toBe('Rental 24m');
    expect(autoScenarioName({ type: 'RENTAL', termMonths: 36, fundingType: 'FUNDER' })).toBe('Rental 36m · funder');
    expect(autoScenarioName({ type: 'SALE', termMonths: 36, fundingType: 'FUNDER' })).toBe('Sale');
  });

  it('a new line snapshots the catalogue cost and list prices', () => {
    expect(lineFromProduct(product, 120)).toEqual({ productId: 'p1', description: 'Tracker Pro', quantity: 120, unitCost: 1850, unitSalePrice: 3200, monthlyFee: 189 });
  });

  it('a sale carries no escalation; a cloned scenario copies lines without their ids', () => {
    const rental = newScenarioDraft('s1', 'RENTAL', defaults, { lines: [{ id: 'l1', ...lineFromProduct(product, 10) }] });
    const sale = newScenarioDraft('s2', 'SALE', defaults, { lines: rental.lines });
    expect(rental.escalationPct).toBe(6);
    expect(sale.escalationPct).toBe(0);
    expect(sale.lines[0]).not.toHaveProperty('id');
    expect(sale.name).toBe('Sale');
    expect(scenarioDraftSchema.safeParse(sale).success).toBe(true);
  });

  it('maps to engine input: rental ignores sale price and platform fee; sale ignores funding', () => {
    const r = newScenarioDraft('s1', 'RENTAL', defaults, { lines: [lineFromProduct(product, 100)], fundingType: 'FUNDER' });
    const ri = toEngineInput(r);
    expect(ri.lines[0]!.unitSalePrice).toBe(0);
    expect(ri.platformFeeAnnual).toBe(0);
    expect(ri.funding.type).toBe('FUNDER');
    const s = newScenarioDraft('s2', 'SALE', defaults, { lines: [lineFromProduct(product, 100)], fundingType: 'FUNDER' });
    const si = toEngineInput(s);
    expect(si.funding.type).toBe('OWN_CASH');
    expect(si.platformFeeAnnual).toBe(300);
    expect(si.lines[0]!.monthlyFee).toBe(0); // hidden on a sale, so it never counts
    // and the engine accepts both
    expect(runScenario(ri).mrr).toBe(18900);
    expect(runScenario(si).revenue.hardware).toBe(320000);
  });

  it('rejects out-of-range input', () => {
    const d = newScenarioDraft('s1', 'RENTAL', defaults);
    expect(scenarioDraftSchema.safeParse({ ...d, termMonths: 0 }).success).toBe(false);
    expect(scenarioDraftSchema.safeParse({ ...d, funder: { ...d.funder, fundedPct: 150 } }).success).toBe(false);
  });
});

describe('switching structure', () => {
  it('fills a missing sale price from the catalogue but keeps prices the user set', () => {
    const fromRental = { ...lineFromProduct(product, 10), unitSalePrice: 0 };
    const negotiated = { ...lineFromProduct(product, 5), unitSalePrice: 2900 };
    const [a, b] = fillMissingPrices([fromRental, negotiated], 'SALE', [product]);
    expect(a!.unitSalePrice).toBe(3200);
    expect(b!.unitSalePrice).toBe(2900);
  });
});
