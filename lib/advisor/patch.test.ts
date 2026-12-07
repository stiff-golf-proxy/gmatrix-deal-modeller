import { describe, expect, it } from 'vitest';
import { newScenarioDraft, lineFromProduct } from '@/lib/deals/scenario';
import { runScenario } from '@/lib/engine';
import { toEngineInput } from '@/lib/deals/scenario';
import { applyScenarioPatch, changedAreas, findProduct } from './patch';
import { summariseResult } from './summary';

const pro = { id: 'p1', name: 'G Matrix Tracker Pro', sku: 'GM-TRK-PRO', unitCost: 1850, defaultSalePrice: 3200, defaultMonthlyFee: 189, defaultPlatformFee: 300 };
const lite = { id: 'p2', name: 'G Matrix Tracker Lite', sku: 'GM-TRK-LITE', unitCost: 1100, defaultSalePrice: 1950, defaultMonthlyFee: 129, defaultPlatformFee: 300 };
const cat = [pro, lite];
const base = () => newScenarioDraft('s1', 'RENTAL', { discountRatePct: 12, escalationPct: 0, platformFeeAnnual: 300 }, { lines: [lineFromProduct(pro, 150, 'RENTAL')] });

describe('advisor scenario patch', () => {
  it('finds products by id, SKU or name', () => {
    expect(findProduct(cat, 'GM-TRK-LITE')?.id).toBe('p2');
    expect(findProduct(cat, 'tracker pro')?.id).toBe('p1');
    expect(findProduct(cat, 'p2')?.id).toBe('p2');
  });
  it('changes quantity, switches funding and adds a SIM cost, with plain-language change lines', () => {
    const { draft, changes } = applyScenarioPatch(base(), { lines: [{ product: 'Tracker Pro', quantity: 200 }], funding: { type: 'FUNDER' }, addCosts: [{ label: 'SIM', amount: 35, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' }] }, cat);
    expect(draft.lines[0]!.quantity).toBe(200);
    expect(draft.fundingType).toBe('FUNDER');
    expect(draft.additionalCosts).toHaveLength(1);
    expect(changes).toEqual(['Quantity of G Matrix Tracker Pro 150 → 200', 'Funding own cash → funder', 'Added cost “SIM” R 35 a month per unit']);
  });
  it('adds a new product line and refuses unknown products', () => {
    const { draft } = applyScenarioPatch(base(), { lines: [{ product: 'GM-TRK-LITE', quantity: 40 }] }, cat);
    expect(draft.lines.map((l) => [l.productId, l.quantity, l.monthlyFee])).toEqual([['p1', 150, 189], ['p2', 40, 129]]);
    expect(() => applyScenarioPatch(base(), { lines: [{ product: 'Teleporter', quantity: 1 }] }, cat)).toThrow(/catalogue/);
  });
  it('builds the brief’s instalment example: own the devices, 20% deposit, 18 monthly instalments', () => {
    const { draft } = applyScenarioPatch(base(), { type: 'CUSTOM', custom: { depositPct: 20, instalments: 18, frequencyMonths: 1 } }, cat);
    const r = runScenario(toEngineInput(draft));
    expect(r.type).toBe('CUSTOM');
    expect(r.months[0]!.inflowHardware).toBeCloseTo(150 * 3200 * 0.2);
    expect(draft.name).toBe('Custom 36m');
  });
  it('refuses funder finance on a sale', () => {
    const sale = newScenarioDraft('s2', 'SALE', { discountRatePct: 12, escalationPct: 0, platformFeeAnnual: 300 }, { lines: [lineFromProduct(pro, 10, 'SALE')] });
    expect(() => applyScenarioPatch(sale, { funding: { type: 'FUNDER' } }, cat)).toThrow(/rental and custom/);
  });
  it('reports which parts of the screen changed', () => {
    expect(changedAreas({ termMonths: 24 })).toEqual(['deal', 'results']);
    expect(changedAreas({ funding: { type: 'OWN_CASH' }, lines: [] })).toEqual(['lines', 'funding', 'results']);
  });
});

describe('advisor result summary', () => {
  const r = runScenario(toEngineInput(base()));
  it('hides internal figures in Customer mode', () => {
    const s = summariseResult(r, { customerMode: true }) as Record<string, unknown>;
    expect(s.grossProfit).toBeUndefined();
    expect(s.grossMarginPct).toBeUndefined();
    expect(s.npv).toBeUndefined();
    expect(s.peakCashNeed).toBeUndefined();
    expect(s.monthlyRecurring).toBe(150 * 189);
  });
  it('reports approval status from the engine', () => {
    const s = summariseResult(r, { rules: { minGrossMarginPct: 99, maxPeakCash: null, tcvThreshold: null } }) as { approval: { needsManagementApproval: boolean; reasons: string[] } };
    expect(s.approval.needsManagementApproval).toBe(true);
    expect(s.approval.reasons[0]).toMatch(/margin/i);
  });
  it('changes a sizing count, and a quantity set directly replaces its rule', () => {
    const d = { ...base(), worksheet: { ...base().worksheet, drivers: [{ key: 'cyl', label: 'Cylinders', value: 100 }] }, lines: [{ ...lineFromProduct(pro, 0, 'RENTAL'), key: 'a', qty: { mode: 'DRIVER' as const, driver: 'cyl', per: 2 } }] };
    const grown = applyScenarioPatch(d, { drivers: [{ label: 'cylinders', value: 300 }] }, cat);
    expect(grown.draft.lines[0]!.quantity).toBe(600);
    expect(grown.changes).toEqual(['Cylinders 100 → 300']);
    expect(changedAreas({ drivers: [{ label: 'x', value: 1 }] })).toContain('sizing');
    const fixed = applyScenarioPatch(grown.draft, { lines: [{ product: 'Tracker Pro', quantity: 50 }], drivers: [{ label: 'Cylinders', value: 900 }] }, cat);
    expect(fixed.draft.lines[0]!.quantity).toBe(50);
    expect(fixed.draft.lines[0]!.qty).toEqual({ mode: 'FIXED' });
  });
  it('sets a subscription rate on rentals only', () => {
    const { draft } = applyScenarioPatch(base(), { subscriptionRate: 16.5 }, cat);
    expect(draft.subscription).toMatchObject({ enabled: true, monthlyRate: 16.5 });
    expect(() => applyScenarioPatch({ ...base(), type: 'SALE' }, { subscriptionRate: 10 }, cat)).toThrow(/rental/);
  });
  it('sets rollout waves and switches the rollout on', () => {
    const { draft, changes } = applyScenarioPatch(base(), { rollout: { waves: [{ label: 'Pilot', month: 0, pct: 20 }, { label: 'Rest', month: 6, pct: 80 }] } }, cat);
    expect(draft.rollout.enabled).toBe(true);
    expect(draft.rollout.waves).toHaveLength(2);
    expect(changes[0]).toBe('Rollout switched on');
    expect(changedAreas({ rollout: { enabled: true } })).toContain('rollout');
  });
  it('sets per-line rollout timing by name', () => {
    const d = base();
    const name = d.lines[0]!.description;
    const { draft, changes } = applyScenarioPatch(d, { rollout: { enabled: true, waves: [{ label: 'Pilot', month: 2, pct: 100 }], timing: [{ item: name, mode: 'FIRST', leadMonths: 2 }] } }, cat);
    expect(draft.lines[0]!.timing).toEqual({ mode: 'FIRST', leadMonths: 2 });
    expect(changes.at(-1)).toBe(`${name} rolls out all with the first wave, 2 months ahead`);
    expect('timing' in draft.rollout).toBe(false);
    expect(() => applyScenarioPatch(d, { rollout: { timing: [{ item: 'Nope', mode: 'FIRST', leadMonths: 0 }] } }, cat)).toThrow(/Nope/);
  });
  it('sets the subscription’s rollout timing', () => {
    const d = { ...base(), type: 'RENTAL' as const, subscription: { enabled: true, label: 'Per cylinder', qty: { mode: 'FIXED' as const }, quantity: 100, monthlyRate: 10 } };
    const { draft } = applyScenarioPatch(d, { rollout: { timing: [{ item: 'subscription', mode: 'FIRST', leadMonths: 0 }] } }, cat);
    expect(draft.subscription.timing).toEqual({ mode: 'FIRST', leadMonths: 0 });
  });
  it('sets a line’s own go-live lag, dropping it when it matches the rollout’s', () => {
    const d = base();
    const name = d.lines[0]!.description;
    const on = { enabled: true, activationLagMonths: 2, waves: [{ label: 'All', month: 0, pct: 100 }] };
    const { draft, changes } = applyScenarioPatch(d, { rollout: { ...on, timing: [{ item: name, mode: 'WAVES', leadMonths: 0, lagMonths: 1 }] } }, cat);
    expect(draft.lines[0]!.timing).toEqual({ mode: 'WAVES', leadMonths: 0, lagMonths: 1 });
    expect(changes.at(-1)).toMatch(/live 1 months after ordering/);
    expect(applyScenarioPatch(d, { rollout: { ...on, timing: [{ item: name, mode: 'WAVES', leadMonths: 0, lagMonths: 2 }] } }, cat).draft.lines[0]!.timing).toBeUndefined();
  });
});
