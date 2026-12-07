import { describe, expect, it } from 'vitest';
import { applyOverrides, parseProgramme, runCases, sensitivity } from './analysis';
import { deploymentCurve, priceFromMargin, runProgramme } from './engine';
import { AMADLOZI } from './fixtures/amadlozi';
import { ALL_PROGRAMMES } from './fixtures';
import type { ProgrammeDraft } from './schema';

const minimal = (over: Partial<ProgrammeDraft> = {}): ProgrammeDraft => ({
  horizonMonths: 24,
  rollout: { unitLabel: 'units', phases: [{ label: 'All', startMonth: 1, endMonth: 1, units: 10 }] },
  streams: [{ key: 'kit', type: 'UNIT_SALE', label: 'Kit', group: 'HARDWARE', unitCost: 100, unitPrice: 150 }],
  ...over,
});

describe('programme engine — aMadlozi reconciles to its own funding workbook', () => {
  const p = parseProgramme(AMADLOZI);
  const r = runProgramme(p);

  it('rental book: revenue, allowances, funding cost, peak and break-even', () => {
    const b = r.book!;
    expect(b.hardwareFunded).toBeCloseTo(950 * 2_496.25, 0);
    expect(b.revenue).toBeCloseTo(7_763_400, 0);
    expect(b.allowances).toBeCloseTo(530_456, -1);
    expect(b.fundingCost).toBeCloseTo(49_576, -1);
    // Workbook: R260,596 in month 24, back in the black from month 37.
    expect(Math.abs(b.peakFunding - 260_596)).toBeLessThan(500);
    expect(b.peakMonth).toBe(24);
    expect(b.breakevenMonth).toBe(37);
    // Workbook: R4,811,931 over the full life; roughly break-even (−R33k) inside 36 months.
    expect(Math.abs(b.profitLife - 4_811_931)).toBeLessThan(100);
    expect(Math.abs(b.profitWindow - -33_218)).toBeLessThan(500);
  });

  it('whole programme: revenue, cash profit and lowest balance', () => {
    expect(r.totals.revenue).toBeCloseTo(12_606_706, -1);
    expect(Math.abs(r.totals.cashProfit - 7_385_904)).toBeLessThan(100);
    expect(r.metrics.lowestBalance).toBeCloseTo(143_730, -1);
    expect(r.metrics.peakFunding).toBe(0);
  });

  it('unit economics: rent vs buy per truck', () => {
    const u = r.unitEconomics!;
    expect(u.buy!.gp).toBeCloseTo(3_067.64, 2);
    expect(u.rent!.gp).toBeCloseTo(5_117.38, 1);
    expect(u.rent!.recoveryMonths).toBe(11);
    expect(u.recurringGpPerUnit).toBeCloseTo(1_197.54 + 0.2, 0);
  });

  it('cases run and move in the expected direction', () => {
    const cases = runCases(p, r);
    const by = Object.fromEntries(cases.map((c) => [c.key, c.summary!]));
    expect(cases.every((c) => !c.error)).toBe(true);
    expect(by['r278']!.cashProfit).toBeGreaterThan(by['base']!.cashProfit);
    expect(by['loss-15']!.cashProfit).toBeLessThan(by['base']!.cashProfit);
    expect(by['all-bought']!.cashProfit).toBeLessThan(by['base']!.cashProfit);
  });

  it('sensitivity covers the main levers, widest first', () => {
    const levers = sensitivity(p);
    expect(levers.map((l) => l.key)).toEqual(expect.arrayContaining(['volume', 'price', 'hw-cost', 'bad-debt', 'funding']));
    const widths = levers.map((l) => Math.abs(l.high.npv - l.low.npv));
    expect([...widths].sort((a, b) => b - a)).toEqual(widths);
  });
});

describe('programme engine — mechanics', () => {
  it('spreads a phase evenly and sizes pct phases from the driver', () => {
    const p = parseProgramme(
      minimal({ drivers: [{ key: 'fleet', label: 'Fleet', value: 1_000 }], rollout: { unitLabel: 'u', driver: 'fleet', phases: [{ label: 'A', startMonth: 2, endMonth: 5, pct: 40 }, { label: 'B', startMonth: 6, endMonth: 6, units: 10 }] } }),
    );
    const c = deploymentCurve(p);
    expect(c.slice(0, 6)).toEqual([0, 100, 100, 100, 100, 10]);
  });

  it('prices from margin and resolves dollar costs with the landed factor', () => {
    expect(priceFromMargin(96, 40, 5)).toBe(160);
    const p = parseProgramme(minimal({ fxRate: 18, landedFactor: 1.11, roundTo: 5, streams: [{ key: 'tag', type: 'UNIT_SALE', label: 'Tag', group: 'HARDWARE', costUsd: 4.8, landed: true, marginPct: 40 }] }));
    const s = runProgramme(p).streams[0]!;
    expect(s.unitCost).toBeCloseTo(95.904, 3);
    expect(s.unitPrice).toBe(160);
  });

  it('applies customer and supplier payment offsets, never before month 1', () => {
    const p = parseProgramme(
      minimal({
        rollout: { unitLabel: 'u', phases: [{ label: 'A', startMonth: 3, endMonth: 3, units: 10 }] },
        streams: [{ key: 'kit', type: 'UNIT_SALE', label: 'Kit', group: 'HARDWARE', unitCost: 100, unitPrice: 200, customerTerms: [{ offset: -5, pct: 50 }, { offset: 1, pct: 50 }], supplierTerms: [{ offset: -1, pct: 100 }] }],
      }),
    );
    const s = runProgramme(p).streams[0]!;
    expect(s.inflow[0]).toBe(1_000);
    expect(s.inflow[3]).toBe(1_000);
    expect(s.outflow[1]).toBe(1_000);
  });

  it('bills yearly services in advance with a pro-rata final part year, and thins renewals', () => {
    const p = parseProgramme(
      minimal({ horizonMonths: 40, streams: [{ key: 'sub', type: 'UNIT_RECURRING', label: 'Sub', group: 'RECURRING', unitPrice: 120, unitCost: 60, period: 'YEAR', termMonths: 30, renewalPct: 50 }] }),
    );
    const s = runProgramme(p).streams[0]!;
    expect(s.inflow[0]).toBeCloseTo(1_200);
    expect(s.inflow[12]).toBeCloseTo(600);
    expect(s.inflow[24]).toBeCloseTo(300 * 0.5);
  });

  it('credits a development fee against later orders until it is used up', () => {
    const p = parseProgramme(
      minimal({
        rollout: { unitLabel: 'u', phases: [{ label: 'A', startMonth: 4, endMonth: 5, units: 20 }] },
        streams: [
          { key: 'dev', type: 'PROJECT', label: 'Dev fee', group: 'DEVELOPMENT', price: 1_500, cost: 0, costMonths: { startMonth: 1, endMonth: 1 }, payments: [{ month: 1, pct: 100 }], creditAgainst: ['kit'] },
          { key: 'kit', type: 'UNIT_SALE', label: 'Kit', group: 'HARDWARE', unitCost: 50, unitPrice: 100 },
        ],
      }),
    );
    const r = runProgramme(p);
    const kit = r.streams.find((s) => s.key === 'kit')!;
    const dev = r.streams.find((s) => s.key === 'dev')!;
    expect(kit.inflow[3]).toBe(0);
    expect(kit.inflow[4]).toBe(500);
    expect(dev.revenue).toBeCloseTo(0);
    // The fee was a prepayment: R2,000 of orders less R1,500 credited, plus the R1,500 fee itself.
    expect(r.totals.revenue).toBeCloseTo(500 + 1_500 - 1_500);
  });

  it('a bundled stream keeps its cost but bills nothing', () => {
    const p = parseProgramme(minimal({ streams: [{ key: 'kit', type: 'UNIT_SALE', label: 'Kit', group: 'HARDWARE', unitCost: 100, unitPrice: 150, billing: 'BUNDLED' }] }));
    const r = runProgramme(p);
    expect(r.totals.revenue).toBe(0);
    expect(r.totals.cost).toBe(1_000);
  });

  it('risk-weights cash after each gate', () => {
    const p = parseProgramme(
      minimal({
        rollout: { unitLabel: 'u', phases: [{ label: 'A', startMonth: 6, endMonth: 6, units: 10 }] },
        gates: [{ month: 3, label: 'Go', probabilityPct: 50 }],
        streams: [{ key: 'kit', type: 'UNIT_SALE', label: 'Kit', group: 'HARDWARE', unitCost: 100, unitPrice: 150 }],
      }),
    );
    const r = runProgramme(p);
    expect(r.metrics.probability).toBe(0.5);
    expect(r.metrics.riskCashProfit).toBeCloseTo(250);
    expect(r.totals.cashProfit).toBeCloseTo(500);
  });

  it('warns when cash falls after the horizon', () => {
    const p = parseProgramme(minimal({ horizonMonths: 12, streams: [{ key: 'r', type: 'UNIT_RENTAL', label: 'Rent', group: 'RENTAL', unitCost: 100, monthlyRent: 10, termMonths: 36 }] }));
    expect(runProgramme(p).warnings[0]).toMatch(/after month 12/);
  });

  it('overrides by key and by index, and rejects bad paths', () => {
    const p = parseProgramme(AMADLOZI);
    const q = applyOverrides(p, [
      { path: 'streams.kit-rental.monthlyRent', value: 300 },
      { path: 'rollout.phases.0.units', value: 10 },
      { path: 'drivers.trucks.value', value: 1 },
    ]);
    expect(q.streams.find((s) => s.key === 'kit-rental')).toMatchObject({ monthlyRent: 300 });
    expect(q.rollout.phases[0]!.units).toBe(10);
    expect(() => applyOverrides(p, [{ path: 'streams.nope.unitCost', value: 1 }])).toThrow(/nothing called/);
  });

  it('rejects duplicate stream keys', () => {
    expect(() =>
      parseProgramme(minimal({ streams: [{ key: 'a', type: 'UNIT_SALE', label: 'A', group: 'HARDWARE' }, { key: 'a', type: 'UNIT_SALE', label: 'B', group: 'HARDWARE' }] })),
    ).toThrow(/share the key/);
  });
});

describe('the loaded opportunities', () => {
  for (const [name, draft] of Object.entries(ALL_PROGRAMMES)) {
    it(`${name}: parses, runs without spill and every case runs`, () => {
      const p = parseProgramme(draft.programme);
      const r = runProgramme(p);
      expect(r.warnings).toEqual([]);
      expect(r.totals.revenue).toBeGreaterThan(0);
      for (const c of runCases(p, r)) expect(c.error).toBeUndefined();
    });
  }
});
