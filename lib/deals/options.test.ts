import { describe, expect, it } from 'vitest';
import { bestOption, hardwarePriceAt, newOptionsModel, optionsModelSchema, parseOptionsModel, priceAtMarkup, reshapeOption, runOption, serviceFeeAt, type DealOption, type OptionsModel } from './options';

// Nova Solis BTT2, from the internal cost model (10,000 units, R17/USD).
const base = () => newOptionsModel({ units: 10_000, hardwareUnit: 1574.74, developmentTotal: 2_889_950, serveMonthly: 23.94, capitalPct: 6 });
const opt = (m: OptionsModel, id: string) => m.options.find((o) => o.id === id) as DealOption;
const lease = (term: number, rental: number, fee = 40): DealOption => ({ id: 'x', label: 'X', kind: 'SERVICE', termMonths: term, hardwarePrice: rental, serviceFee: fee });

describe('options model', () => {
  it('starts with three options, combined first and put forward', () => {
    const m = base();
    expect(m.options.map((o) => o.kind)).toEqual(['COMBINED', 'SERVICE', 'SALE']);
    expect(m.starredId).toBe('a');
    expect(optionsModelSchema.safeParse(m).success).toBe(true);
    expect(optionsModelSchema.safeParse({ ...m, options: m.options.slice(0, 2) }).success).toBe(false);
  });

  it('prices hardware and service separately, each at its own margin', () => {
    const m = base();
    expect(serviceFeeAt(m, 0.4)).toBe(40);
    expect(hardwarePriceAt(m, { kind: 'SERVICE', termMonths: 36 }, 0.4)).toBe(93); // + R40 = the quoted R133
    expect(hardwarePriceAt(m, { kind: 'SERVICE', termMonths: 48 }, 0.4)).toBe(72);
    expect(hardwarePriceAt(m, { kind: 'SERVICE', termMonths: 60 }, 0.4)).toBe(59); // + R40 = the quoted R99
    expect(hardwarePriceAt(m, { kind: 'SALE', termMonths: 60 }, 0.4)).toBe(3110);
    // A higher hardware margin moves only the hardware price.
    expect(hardwarePriceAt(m, { kind: 'SALE', termMonths: 60 }, 0.3)).toBeLessThan(3110);
    expect(serviceFeeAt(m, 0.6)).toBe(60);
  });

  it('reproduces the quoted options, split into hardware and service', () => {
    const m = base();
    const a = runOption(m, lease(36, 93));
    expect(a.monthly).toBe(133);
    expect(a.gp.total).toBeCloseTo(19_206_950, -2);
    expect(a.margin.service!).toBeCloseTo(0.4015, 4);
    expect(a.paybackMonth).toBe(18); // 17.1 months, so recovered in month 18
    expect(a.peakCash).toBeCloseTo(18_637_350, -1);
    const c = runOption(m, opt(m, 'c'));
    expect(c.upfront).toBe(3110);
    expect(c.gp.hardware).toBeCloseTo(12_462_650, -2);
    expect(c.gp.service).toBeCloseTo(9_636_000, -2);
    expect(c.paybackMonth).toBe(0);
  });

  it('combined: hardware at cost + 10%, the rest earned on a higher service fee', () => {
    const m = base();
    const o = opt(m, 'a');
    expect(o).toMatchObject({ hardwarePrice: 2050, serviceFee: 58 });
    const r = runOption(m, o);
    expect(r.markup!).toBeCloseTo(0.1, 2);
    expect(r.margin.hardware!).toBeCloseTo(0.091, 3);
    expect(r.margin.service!).toBeCloseTo(0.587, 3);
    expect(r.margin.total!).toBeGreaterThanOrEqual(0.4);
    // R10 more a month adds R6m over 60 months on 10,000 units.
    expect(runOption(m, { ...o, serviceFee: 68 }).gp.total - r.gp.total).toBeCloseTo(6_000_000, -1);
  });

  it('reshaping: a new structure gets fresh prices; a lease keeps its hardware margin over a new term', () => {
    let m = reshapeOption(base(), 'c', { kind: 'SERVICE' });
    expect(opt(m, 'c')).toMatchObject({ hardwarePrice: 59, serviceFee: 40 });
    m = reshapeOption(m, 'c', { termMonths: 36 });
    expect(opt(m, 'c').hardwarePrice).toBe(93);
    expect(bestOption(base())!.option.id).toBe('b');
  });

  it('reads models saved with one target and a shared service fee', () => {
    const m = base();
    const legacy = {
      units: m.units,
      targetGpPct: 40,
      costs: m.costs,
      serviceFee: 40,
      starredId: 'a',
      costNote: '',
      options: [
        { id: 'a', label: 'Option A', kind: 'COMBINED', termMonths: 60, monthlyFee: 58, salePrice: 0, markupPct: 10 },
        { id: 'b', label: 'Option B', kind: 'SERVICE', termMonths: 60, monthlyFee: 99, salePrice: 0, markupPct: 10 },
        { id: 'c', label: 'Option C', kind: 'SALE', termMonths: 60, monthlyFee: 0, salePrice: 3110, markupPct: 10 },
      ],
    };
    const p = parseOptionsModel(legacy)!;
    expect(p.options.map((o) => [o.hardwarePrice, o.serviceFee])).toEqual([
      [priceAtMarkup(m, 0.1), 58],
      [59, 40],
      [3110, 40],
    ]);
    expect(parseOptionsModel({ nonsense: true })).toBeNull();
  });

  it('a monthly fee below the cost to serve never pays back', () => {
    expect(runOption(base(), lease(36, 0, 20)).paybackMonth).toBeNull();
  });
});
