import { describe, expect, it } from 'vitest';
import { bestOption, combinedUpfront, customerPrice, newOptionsModel, optionsModelSchema, priceAtTarget, reshapeOption, runOption, targetPrice, targetServiceFee, type DealOption, type OptionsModel } from './options';

// Nova Solis BTT2, from the internal cost model (10,000 units, R17/USD).
const base = () => newOptionsModel({ units: 10_000, hardwareUnit: 1574.74, developmentTotal: 2_889_950, serveMonthly: 23.94, capitalPct: 6 });
const opt = (m: OptionsModel, id: string) => m.options.find((o) => o.id === id) as DealOption;
const svc = (m: OptionsModel, term: number, fee?: number): DealOption => {
  const o = { ...opt(m, 'b'), termMonths: term };
  return { ...o, monthlyFee: fee ?? targetPrice(m, o) };
};

describe('options model', () => {
  it('starts with three options, combined first and put forward', () => {
    const m = base();
    expect(m.options.map((o) => o.kind)).toEqual(['COMBINED', 'SERVICE', 'SALE']);
    expect(m.starredId).toBe('a');
    expect(optionsModelSchema.safeParse(m).success).toBe(true);
    expect(optionsModelSchema.safeParse({ ...m, options: m.options.slice(0, 2) }).success).toBe(false);
  });

  it('prices at the target GP the way the cost model does', () => {
    const m = base();
    expect(targetServiceFee(m)).toBe(40);
    expect(targetPrice(m, svc(m, 36))).toBe(133);
    expect(targetPrice(m, svc(m, 48))).toBe(112);
    expect(targetPrice(m, svc(m, 60))).toBe(99);
    expect(opt(m, 'c').salePrice).toBe(3110);
  });

  it('reproduces the quoted options: about 40% GP, split into hardware and service', () => {
    const m = base();
    const a = runOption(m, svc(m, 36, 133));
    expect(a.hardwarePrice).toBe(93);
    expect(a.gp.total).toBeCloseTo(19_206_950, -2);
    expect(a.margin.service!).toBeCloseTo(0.4015, 4);
    expect(a.paybackMonth).toBe(18); // 17.1 months, so recovered in month 18
    expect(a.peakCash).toBeCloseTo(18_637_350, -1);
    const c = runOption(m, opt(m, 'c'));
    expect(c.gp.hardware).toBeCloseTo(12_462_650, -2);
    expect(c.gp.service).toBeCloseTo(9_636_000, -2);
    expect(c.peakCash).toBe(0);
    expect(c.paybackMonth).toBe(0);
  });

  it('combined: hardware at cost plus markup, the rest earned on the monthly fee', () => {
    const m = base();
    const o = opt(m, 'a');
    expect(combinedUpfront(m, o)).toBe(2050);
    expect(o.monthlyFee).toBe(58);
    expect(customerPrice(m, o)).toEqual({ upfront: 2050, monthly: 58 });
    const r = runOption(m, o);
    expect(r.margin.hardware!).toBeCloseTo(0.091, 3);
    expect(r.margin.service!).toBeCloseTo(0.587, 3);
    expect(r.margin.total!).toBeGreaterThanOrEqual(0.4);
    // R10 more a month adds R6m over 60 months on 10,000 units.
    const up = runOption(m, { ...o, monthlyFee: 68 });
    expect(up.gp.total - r.gp.total).toBeCloseTo(6_000_000, -1);
  });

  it('reshaping an option re-prices it at target; re-pricing leaves the others alone', () => {
    const m = reshapeOption(base(), 'c', { kind: 'SERVICE', termMonths: 36 });
    expect(opt(m, 'c').monthlyFee).toBe(133);
    const hi = priceAtTarget({ ...m, targetGpPct: 50 }, 'c');
    expect(opt(hi, 'c').monthlyFee).toBeGreaterThan(133);
    expect(opt(hi, 'b').monthlyFee).toBe(99);
    expect(bestOption(base())!.option.id).toBe('b');
  });

  it('a service fee below the cost to serve never pays back', () => {
    const m = base();
    expect(runOption(m, svc(m, 36, 20)).paybackMonth).toBeNull();
  });
});
