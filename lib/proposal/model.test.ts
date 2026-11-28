import { describe, expect, it } from 'vitest';
import { lineFromProduct, newScenarioDraft } from '@/lib/deals/scenario';
import { buildProposal, defaultProposalSettings } from './model';

const pro = { id: 'p1', name: 'Tracker Pro', sku: 'GM-TRK-PRO', unitCost: 1850, defaultSalePrice: 3200, defaultMonthlyFee: 189, defaultPlatformFee: 300 };
const defaults = { discountRatePct: 12, escalationPct: 6, platformFeeAnnual: 300 };
const r36 = newScenarioDraft('r36', 'RENTAL', defaults, { lines: [lineFromProduct(pro, 120)], termMonths: 36, installationFee: 25000 });
const r24 = newScenarioDraft('r24', 'RENTAL', defaults, { lines: [{ ...lineFromProduct(pro, 120), monthlyFee: 219 }], termMonths: 24, installationFee: 25000 });
const sale = newScenarioDraft('sale', 'SALE', defaults, { lines: [lineFromProduct(pro, 120)], fundingType: 'FUNDER' });
const base = { reference: 'GM-2026-0002', title: 'Depot trackers', companyName: 'G Matrix', customer: { name: 'Acme Mining', contact: 'Thandi', address: null, registrationNo: null }, vatRatePct: 15, today: new Date('2026-11-28T10:00:00Z') };

describe('proposal model', () => {
  it('shows same-structure scenarios as term options, recommended = selected', () => {
    const m = buildProposal({ ...base, scenarios: [r36, sale, r24], selectedId: 'r36', settings: defaultProposalSettings(30) });
    expect(m.options.map((o) => o.name)).toEqual(['24-month service', '36-month service']);
    expect(m.options.find((o) => o.recommended)?.id).toBe('r36');
    const o = m.options.find((x) => x.id === 'r36')!;
    expect(o.headlineUnitMonthly).toBe(189);
    expect(o.monthly).toEqual({ excl: 22680, vat: 3402, incl: 26082 });
    expect(o.upfront.excl).toBe(25000);
    expect(m.validUntil).toBe('28 December 2026');
  });

  it('omits ROI until theft costs are entered, then uses the recommended option', () => {
    const none = buildProposal({ ...base, scenarios: [r36], selectedId: 'r36', settings: defaultProposalSettings(30) });
    expect(none.roi).toBeNull();
    const s = { ...defaultProposalSettings(30), theftCosts: [{ label: 'Cable', annualAmount: 480000 }, { label: 'Downtime', annualAmount: 360000 }], reductionPct: 70 };
    const m = buildProposal({ ...base, scenarios: [r36], selectedId: 'r36', settings: s });
    expect(m.roi?.annualSaving).toBe(588000);
    expect(m.roi?.paybackMonth).toBe(1);
  });

  it('adds TCO when there is a sale to compare against', () => {
    const m = buildProposal({ ...base, scenarios: [r36, sale], selectedId: 'r36', settings: defaultProposalSettings(30) });
    expect(m.tco?.termMonths).toBe(36);
    expect(m.tco?.buyTotal).toBe(120 * 3200 + 120 * 300 * 3);
  });

  it('never contains internal figures', () => {
    const m = buildProposal({ ...base, scenarios: [r36, sale, r24], selectedId: 'r36', settings: { ...defaultProposalSettings(30), theftCosts: [{ label: 'Cable', annualAmount: 100000 }] } });
    const json = JSON.stringify(m);
    for (const word of ['1850', 'unitCost', 'margin', 'npv', 'irr', 'peakCash', 'funder', 'fundedPct', 'grossProfit']) expect(json.toLowerCase()).not.toContain(word.toLowerCase());
  });
});
