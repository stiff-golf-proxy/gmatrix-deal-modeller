import { describe, expect, it } from 'vitest';
import {
  amortise,
  annualFromMonthly,
  checkApproval,
  compareScenarios,
  customerRoi,
  EngineInputError,
  irr,
  levelPayment,
  npv,
  runScenario,
  totalCostOfOwnership,
  withVat,
  type ScenarioInput,
} from './index';

const base = (over: Partial<ScenarioInput> = {}): ScenarioInput => ({
  type: 'RENTAL',
  termMonths: 36,
  lines: [{ description: 'Tracker', quantity: 100, unitCost: 1000, unitSalePrice: 1500, monthlyFee: 50 }],
  installationFee: 0,
  escalationPct: 0,
  platformFeeAnnual: 0,
  additionalCosts: [],
  discountRatePct: 0,
  funding: { type: 'OWN_CASH' },
  ...over,
});

const sale = (over: Partial<ScenarioInput> = {}) =>
  base({
    type: 'SALE',
    platformFeeAnnual: 300,
    lines: [{ description: 'Tracker', quantity: 100, unitCost: 1000, unitSalePrice: 1500 }],
    ...over,
  });

describe('finance primitives', () => {
  it('npv at zero is the plain sum', () => {
    expect(npv(0, [-100, 50, 60])).toBe(10);
  });

  it('irr solves a simple two-period flow', () => {
    expect(irr([-100, 110])).toBeCloseTo(0.1, 10);
  });

  it('irr is null when flows have no sign change', () => {
    expect(irr([100, 50])).toBeNull();
    expect(irr([-100, -50])).toBeNull();
    expect(irr([0, 0, 0])).toBeNull();
  });

  it('irr picks the root nearest zero when flows have several', () => {
    // −100, +230, −132 has roots at 10% and 20%.
    expect(irr([-100, 230, -132])).toBeCloseTo(0.1, 8);
  });

  it('irr handles a negative return', () => {
    const r = irr([-100, 90]);
    expect(r).toBeCloseTo(-0.1, 10);
  });

  it('irr returns a root that zeroes the NPV for a long annuity', () => {
    const flows = [-100000, ...Array(36).fill(5000)];
    const r = irr(flows)!;
    expect(Math.abs(npv(r, flows))).toBeLessThan(1e-4);
  });

  it('level payment matches the standard annuity formula', () => {
    expect(levelPayment(100000, 0.01, 36)).toBeCloseTo(3321.4309, 3);
    expect(levelPayment(36000, 0, 36)).toBe(1000);
  });

  it('amortisation pays the loan down to the balloon', () => {
    const rows = amortise(100000, 0.01, 36, 20000);
    expect(rows).toHaveLength(36);
    expect(rows.at(-1)!.balloon).toBe(20000);
    expect(rows.at(-1)!.closing).toBeCloseTo(0, 6);
    expect(rows[0]!.interest).toBeCloseTo(1000, 9);
  });

  it('annualises monthly rates by compounding', () => {
    expect(annualFromMonthly(0.01)).toBeCloseTo(Math.pow(1.01, 12) - 1, 12);
  });
});

describe('sale vs rental', () => {
  it('sale: hardware revenue upfront, platform fee yearly in advance', () => {
    const r = runScenario(sale());
    expect(r.revenue.hardware).toBe(150000);
    expect(r.revenue.annuity).toBe(90000);
    expect(r.costs.hardware).toBe(100000);
    expect(r.grossProfit.hardware).toBe(50000);
    expect(r.grossProfit.annuity).toBe(90000);
    expect(r.grossMargin.total).toBeCloseTo(140000 / 240000, 12);
    expect(r.months[0]!.net).toBe(80000);
    expect(r.months[12]!.inflowAnnuity).toBe(30000);
    expect(r.months[24]!.inflowAnnuity).toBe(30000);
    expect(r.peakCashRequirement).toBe(0);
    expect(r.paybackMonth).toBe(0);
    expect(r.irr).toBeNull();
    expect(r.irrStatus).toBe('NO_SIGN_CHANGE');
    expect(r.npv).toBe(140000);
    expect(r.mrr).toBe(2500);
    expect(r.arr).toBe(30000);
    expect(r.tcv).toBe(240000);
  });

  it('rental: device cost month 0, fees in arrears, device cost counted against annuity', () => {
    const r = runScenario(base());
    expect(r.revenue.annuity).toBe(180000);
    expect(r.revenue.hardware).toBe(0);
    expect(r.costs.byClass.annuity).toBe(100000);
    expect(r.grossProfit.annuity).toBe(80000);
    expect(r.months[0]!.net).toBe(-100000);
    expect(r.months[1]!.inflow).toBe(5000);
    expect(r.months).toHaveLength(37);
    expect(r.peakCashRequirement).toBe(100000);
    expect(r.peakCashMonth).toBe(0);
    expect(r.paybackMonth).toBe(20);
    expect(r.irr).not.toBeNull();
    expect(r.mrr).toBe(5000);
  });

  it('rental ignores the unit sale price; sale ignores nothing on the line', () => {
    expect(runScenario(base()).revenue.hardware).toBe(0);
  });

  it('billing in advance moves fees to months 0…n-1 and shortens payback', () => {
    const r = runScenario(base({ billingTiming: 'ADVANCE' }));
    expect(r.months[0]!.inflow).toBe(5000);
    expect(r.months[36]!.inflow).toBe(0);
    expect(r.paybackMonth).toBe(19);
    expect(r.peakCashRequirement).toBe(95000);
  });

  it('sale on payment terms receives the price in the stated month', () => {
    const r = runScenario(sale({ salePaymentMonth: 1, platformFeeAnnual: 0 }));
    expect(r.months[0]!.net).toBe(-100000);
    expect(r.months[1]!.inflowHardware).toBe(150000);
    expect(r.peakCashRequirement).toBe(100000);
    expect(r.paybackMonth).toBe(1);
  });

  it('installation fee is once-off hardware revenue at month 0', () => {
    const r = runScenario(base({ installationFee: 20000 }));
    expect(r.months[0]!.inflowHardware).toBe(20000);
    expect(r.revenue.hardware).toBe(20000);
    expect(r.peakCashRequirement).toBe(80000);
  });

  it('pro-rates the final part-year platform fee', () => {
    const r = runScenario(sale({ termMonths: 18 }));
    expect(r.revenue.annuity).toBeCloseTo(300 * 100 * 1.5, 9);
  });

  it('nothing is rounded inside the engine', () => {
    const r = runScenario(base({ lines: [{ description: 'x', quantity: 1, unitCost: 0, monthlyFee: 100 / 3 }], termMonths: 3 }));
    expect(r.revenue.annuity).toBeCloseTo(100, 12);
    expect(r.months[1]!.inflow).toBe(100 / 3);
  });
});

describe('escalation', () => {
  it('steps monthly fees up every 12 billed months', () => {
    const r = runScenario(base({ lines: [{ description: 'x', quantity: 1, unitCost: 0, monthlyFee: 100 }], termMonths: 24, escalationPct: 10 }));
    expect(r.months[12]!.inflow).toBe(100);
    expect(r.months[13]!.inflow).toBeCloseTo(110, 9);
    expect(r.revenue.annuity).toBeCloseTo(1200 + 1320, 9);
    expect(r.mrr).toBe(100); // MRR is quoted on the starting fee
  });

  it('does not escalate the platform fee or costs', () => {
    const r = runScenario(sale({ escalationPct: 10, additionalCosts: [{ label: 'SIM', amount: 10, frequency: 'MONTHLY', basis: 'PER_DEAL', classification: 'ANNUITY' }] }));
    expect(r.months[24]!.inflowAnnuity).toBe(30000);
    expect(r.months[30]!.outflowAdditional).toBe(10);
  });
});

describe('additional costs', () => {
  const costs = (c: ScenarioInput['additionalCosts'], over: Partial<ScenarioInput> = {}) => runScenario(base({ additionalCosts: c, ...over }));

  it('once-off per deal lands in month 0', () => {
    const r = costs([{ label: 'Survey', amount: 5000, frequency: 'ONCE_OFF', basis: 'PER_DEAL', classification: 'HARDWARE' }]);
    expect(r.months[0]!.outflowAdditional).toBe(5000);
    expect(r.costs.additional).toBe(5000);
    expect(r.costs.byClass.hardware).toBe(5000);
  });

  it('monthly per unit multiplies by total units across all lines, months 1…n', () => {
    const r = costs([{ label: 'SIM', amount: 35, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' }]);
    expect(r.months[0]!.outflowAdditional).toBe(0);
    expect(r.months[1]!.outflowAdditional).toBe(3500);
    expect(r.costs.additional).toBe(126000);
    expect(r.months[1]!.annuityContribution).toBe(5000 - 3500);
  });

  it('annual costs fall at the start of each contract year', () => {
    const r = costs([{ label: 'Insurance', amount: 1200, frequency: 'ANNUAL', basis: 'PER_DEAL', classification: 'ANNUITY' }], { termMonths: 30 });
    expect([0, 12, 24].map((m) => r.months[m]!.outflowAdditional)).toEqual([1200, 1200, 1200]);
    expect(r.costs.additional).toBe(3600);
  });

  it('per unit counts every line', () => {
    const r = runScenario(
      base({
        lines: [
          { description: 'A', quantity: 10, unitCost: 0, monthlyFee: 1 },
          { description: 'B', quantity: 5, unitCost: 0, monthlyFee: 1 },
        ],
        additionalCosts: [{ label: 'Kit', amount: 100, frequency: 'ONCE_OFF', basis: 'PER_UNIT', classification: 'HARDWARE' }],
      }),
    );
    expect(r.months[0]!.outflowAdditional).toBe(1500);
  });
});

describe('hardware funding', () => {
  const funder = (f: Partial<Extract<ScenarioInput['funding'], { type: 'FUNDER' }>> = {}) =>
    runScenario(
      base({
        funding: { type: 'FUNDER', fundedPct: 100, depositPct: 0, annualRatePct: 12, termMonths: 36, balloonPct: 0, upfrontFee: 0, ...f },
      }),
    );

  it('own cash pays the devices in month 0', () => {
    const r = runScenario(base());
    expect(r.months[0]!.outflowHardwarePurchase).toBe(100000);
    expect(r.funderSchedule).toBeNull();
    expect(r.costs.funding).toBe(0);
  });

  it('a full funder removes the month-0 outflow and adds monthly repayments', () => {
    const r = funder();
    expect(r.months[0]!.outflowHardwarePurchase).toBe(0);
    expect(r.months[1]!.outflowFunding).toBeCloseTo(3321.4309, 3);
    expect(r.costs.funding).toBeCloseTo(3321.4309 * 36 - 100000, 1);
    expect(r.costs.hardware).toBe(100000); // GP still carries the full device cost
    expect(r.peakCashRequirement).toBe(0); // 5000 in vs 3321 out every month
    expect(r.paybackMonth).toBe(0);
    expect(r.grossProfit.annuity).toBeCloseTo(180000 - 100000 - r.costs.funding, 6);
  });

  it('own cash vs funder on the same scenario: funder lowers peak cash, costs interest', () => {
    const own = runScenario(base());
    const fun = funder();
    expect(fun.peakCashRequirement).toBeLessThan(own.peakCashRequirement);
    expect(fun.grossProfit.total).toBeLessThan(own.grossProfit.total);
  });

  it('deposit and partial funding are paid by G Matrix at month 0', () => {
    const r = funder({ fundedPct: 80, depositPct: 10, annualRatePct: 0 });
    // funded 80 000; deposit 8 000; principal 72 000; own share 20 000
    expect(r.months[0]!.outflowHardwarePurchase).toBe(28000);
    expect(r.months[1]!.outflowFunding).toBe(2000);
    expect(r.costs.funding).toBeCloseTo(0, 9);
  });

  it('balloon is paid with the final instalment', () => {
    const r = funder({ annualRatePct: 0, balloonPct: 10 });
    expect(r.months[1]!.outflowFunding).toBe(2500);
    expect(r.months[36]!.outflowFunding).toBe(12500);
  });

  it('upfront funder fee is a month-0 outflow and a funding cost', () => {
    const r = funder({ annualRatePct: 0, upfrontFee: 1500 });
    expect(r.months[0]!.outflowFunding).toBe(1500);
    expect(r.costs.funding).toBeCloseTo(1500, 9);
  });

  it('funding longer than the contract extends the horizon and warns', () => {
    const r = funder({ termMonths: 48 });
    expect(r.horizonMonths).toBe(48);
    expect(r.months).toHaveLength(49);
    expect(r.warnings.some((w) => w.includes('beyond the contract term'))).toBe(true);
  });

  it('rental contribution is net of funder repayments', () => {
    const r = funder({ annualRatePct: 0 });
    expect(r.months[1]!.annuityContribution).toBeCloseTo(5000 - 100000 / 36, 9);
  });
});

describe('custom / instalment', () => {
  const custom = (c: Partial<NonNullable<ScenarioInput['custom']>> = {}, over: Partial<ScenarioInput> = {}) =>
    runScenario(
      base({
        type: 'CUSTOM',
        termMonths: 18,
        lines: [{ description: 'Tracker', quantity: 1, unitCost: 8000, unitSalePrice: 12000 }],
        custom: { depositPct: 20, instalments: 12, frequencyMonths: 1, annualRatePct: 0, deferredStartMonths: 0, ...c },
        ...over,
      }),
    );

  it('deposit at month 0 and equal interest-free instalments', () => {
    const r = custom();
    expect(r.months[0]!.inflowHardware).toBe(2400);
    expect(r.months[1]!.inflowHardware).toBe(800);
    expect(r.months[12]!.inflowHardware).toBe(800);
    expect(r.months[13]!.inflowHardware).toBe(0);
    expect(r.revenue.hardware).toBe(12000);
    expect(r.peakCashRequirement).toBe(5600);
  });

  it('interest on the balance is hardware revenue', () => {
    const r = custom({ annualRatePct: 12 });
    expect(r.revenue.hardware).toBeGreaterThan(12000);
    expect(r.months[1]!.inflowHardware).toBeCloseTo(levelPayment(9600, 0.01, 12), 9);
  });

  it('quarterly instalments with a deferred start', () => {
    const r = custom({ instalments: 4, frequencyMonths: 3, deferredStartMonths: 2 });
    expect([5, 8, 11, 14].map((m) => r.months[m]!.inflowHardware)).toEqual([2400, 2400, 2400, 2400]);
    expect(r.months[2]!.inflowHardware).toBe(0);
  });

  it('hybrid: upfront hardware charge plus a service fee, deferred start shifts the fees', () => {
    const r = custom(
      { depositPct: 100, instalments: 0, deferredStartMonths: 3 },
      { lines: [{ description: 'Tracker', quantity: 1, unitCost: 8000, unitSalePrice: 6000, monthlyFee: 300 }] },
    );
    expect(r.months[0]!.inflowHardware).toBe(6000);
    expect(r.months[3]!.inflowAnnuity).toBe(0);
    expect(r.months[4]!.inflowAnnuity).toBe(300);
    expect(r.horizonMonths).toBe(21);
    expect(r.revenue.annuity).toBe(300 * 18);
  });

  it('zero instalments with a part deposit makes the balance due at the start month', () => {
    const r = custom({ depositPct: 50, instalments: 0, deferredStartMonths: 6 });
    expect(r.months[6]!.inflowHardware).toBe(6000);
  });
});

describe('guards', () => {
  it('zero quantity yields zeros, not NaN', () => {
    const r = runScenario(base({ lines: [{ description: 'x', quantity: 0, unitCost: 1000, monthlyFee: 50 }] }));
    expect(r.units).toBe(0);
    expect(r.revenue.total).toBe(0);
    expect(r.grossMargin.total).toBeNull();
    expect(r.irr).toBeNull();
    expect(r.npv).toBe(0);
    expect(r.paybackMonth).toBe(0);
    expect(r.warnings[0]).toMatch(/No units/);
  });

  it('zero cost yields no peak cash and IRR n/a', () => {
    const r = runScenario(base({ lines: [{ description: 'x', quantity: 10, unitCost: 0, monthlyFee: 50 }] }));
    expect(r.peakCashRequirement).toBe(0);
    expect(r.irr).toBeNull();
    expect(r.grossMargin.total).toBe(1);
  });

  it('a loss-making deal never pays back and says so', () => {
    const r = runScenario(base({ lines: [{ description: 'x', quantity: 10, unitCost: 1000, monthlyFee: 1 }] }));
    expect(r.paybackMonth).toBeNull();
    expect(r.warnings.some((w) => w.includes('loses money'))).toBe(true);
  });

  it('rejects negative and invalid inputs with a plain message', () => {
    expect(() => runScenario(base({ lines: [{ description: 'x', quantity: -1, unitCost: 1 }] }))).toThrow(EngineInputError);
    expect(() => runScenario(base({ termMonths: 0 }))).toThrow(/term/);
    expect(() => runScenario(base({ type: 'CUSTOM' }))).toThrow(/schedule/);
    expect(() => runScenario(base({ funding: { type: 'FUNDER', fundedPct: 120, depositPct: 0, annualRatePct: 0, termMonths: 12, balloonPct: 0, upfrontFee: 0 } }))).toThrow(/Funded/);
  });

  it('discounting lowers NPV for a positive rate', () => {
    const r0 = runScenario(base());
    const r10 = runScenario(base({ discountRatePct: 10 }));
    expect(r10.npv).toBeLessThan(r0.npv);
    expect(r0.npv).toBe(80000);
  });

  it('IRR is n/a, not a misleading negative, when there is no cash investment', () => {
    // Sale paid upfront, then small monthly costs and yearly platform fees: flows change sign, but
    // cumulative cash never goes negative.
    const r = runScenario(sale({ additionalCosts: [{ label: 'SIM', amount: 18, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' }] }));
    expect(r.peakCashRequirement).toBe(0);
    expect(r.irr).toBeNull();
    expect(r.irrStatus).toBe('NO_INVESTMENT');
  });

  it('IRR is reported for a genuine investment', () => {
    const r = runScenario(base());
    expect(r.irrStatus).toBe('OK');
    expect(r.irr).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    expect(runScenario(base())).toEqual(runScenario(base()));
  });
});

describe('comparison, approval and customer outputs', () => {
  it('highlights best NPV and lowest peak cash', () => {
    const items = [
      { id: 'sale', name: 'Sale', result: runScenario(sale()) },
      { id: 'rent', name: 'Rental 36m', result: runScenario(base({ lines: [{ description: 'T', quantity: 100, unitCost: 1000, monthlyFee: 80 }] })) },
    ];
    const s = compareScenarios(items);
    expect(s.bestNpvId).toBe('rent'); // 288 000 − 100 000 vs 140 000
    expect(s.lowestPeakCashId).toBe('sale');
  });

  it('flags every breached approval rule', () => {
    const r = runScenario(base());
    const check = checkApproval(r, { minGrossMarginPct: 50, maxPeakCash: 50000, tcvThreshold: 100000 });
    expect(check.required).toBe(true);
    expect(check.reasons.map((x) => x.rule)).toEqual(['MARGIN_FLOOR', 'PEAK_CASH', 'TCV_THRESHOLD']);
    expect(checkApproval(r, { minGrossMarginPct: 40, maxPeakCash: null, tcvThreshold: null }).required).toBe(false);
  });

  it('customer ROI and payback', () => {
    const payments = [20000, ...Array(36).fill(2000)];
    const roi = customerRoi({ theftCosts: [{ label: 'Cable', annualAmount: 100000 }, { label: 'Downtime', annualAmount: 20000 }], reductionPct: 50, customerPayments: payments, termMonths: 36 });
    expect(roi.annualSaving).toBe(60000);
    expect(roi.totalSaving).toBe(180000);
    expect(roi.totalServiceCost).toBe(92000);
    expect(roi.roi).toBeCloseTo((180000 - 92000) / 92000, 12);
    expect(roi.paybackMonth).toBe(7);
  });

  it('TCO compares what the customer pays to buy vs rent', () => {
    const t = totalCostOfOwnership(runScenario(sale()), runScenario(base()));
    expect(t.buy.total).toBe(240000);
    expect(t.service.total).toBe(180000);
    expect(t.serviceSaving).toBe(60000);
  });

  it('VAT is added only on customer-facing outputs', () => {
    expect(withVat(1000, 15)).toEqual({ excl: 1000, vat: 150, incl: 1150 });
  });
});
