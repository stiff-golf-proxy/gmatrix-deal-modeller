import { describe, expect, it } from 'vitest';
import { addMonths, computeCoverage, monthsBetween, overheadsFor } from './engine';

const base = {
  today: '2026-11',
  overheads: [{ monthlyAmount: 500_000, from: '2026-01', to: null }],
  opening: { monthly: 60_000, from: '2026-11' },
  signed: [],
  pipeline: [],
  target: null,
};

describe('month helpers', () => {
  it('adds and diffs months across years', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthsBetween('2026-11', '2027-02')).toBe(3);
  });
  it('overheads respect effective dates', () => {
    const lines = [{ monthlyAmount: 100, from: '2026-01', to: '2026-06' }, { monthlyAmount: 150, from: '2026-07', to: null }];
    expect(overheadsFor(lines, '2026-06')).toBe(100);
    expect(overheadsFor(lines, '2026-07')).toBe(150);
  });
});

describe('overhead coverage', () => {
  it('opening book only: 12% coverage, gap and no units figure without rental deals', () => {
    const r = computeCoverage(base);
    expect(r.current.ratio).toBeCloseTo(0.12, 12);
    expect(r.gap).toBe(440_000);
    expect(r.unitsNeeded).toBeNull();
    expect(r.points.find((p) => p.month === '2026-10')!.opening).toBe(0); // before the as-at date
  });

  it('signed deals count from their start and roll off at the end of the term', () => {
    const r = computeCoverage({ ...base, signed: [{ id: 'd1', start: '2026-10', contribution: Array(12).fill(20_000), rentalUnits: 100 }] });
    expect(r.current.contracted).toBe(80_000);
    expect(r.points.find((p) => p.month === '2027-09')!.contracted).toBe(80_000);
    expect(r.points.find((p) => p.month === '2027-10')!.contracted).toBe(60_000);
    expect(r.rollOffs).toEqual([{ month: '2027-10', amount: 20_000 }]);
    expect(r.avgContributionPerRentalUnit).toBe(200);
    expect(r.unitsNeeded).toBe(Math.ceil(420_000 / 200));
  });

  it('a lapsed deal stops counting from the lapse month', () => {
    const r = computeCoverage({ ...base, signed: [{ id: 'd1', start: '2026-06', contribution: Array(36).fill(10_000), rentalUnits: 50, endedFrom: '2026-11' }] });
    expect(r.current.contracted).toBe(60_000);
    expect(r.points.find((p) => p.month === '2026-10')!.contracted).toBe(10_000); // opening not yet, deal still live
  });

  it('weighted pipeline is separate and only forward-looking; on-track uses the projection', () => {
    const pipeline = [{ id: 'p1', start: '2027-01', contribution: Array(36).fill(500_000), rentalUnits: 0, probability: 0.9 }];
    const r = computeCoverage({ ...base, pipeline, target: '2027-06' });
    expect(r.current.weightedPipeline).toBe(0);
    const jan = r.points.find((p) => p.month === '2027-01')!;
    expect(jan.ratio).toBeCloseTo(0.12, 12);
    expect(jan.projectedRatio).toBeCloseTo((60_000 + 450_000) / 500_000, 12);
    expect(r.onTrack).toMatchObject({ reaches: true, firstMonthAt100: '2027-01' });
    expect(computeCoverage({ ...base, target: '2027-06' }).onTrack?.reaches).toBe(false);
  });

  it('no overheads → no ratio rather than infinity', () => {
    expect(computeCoverage({ ...base, overheads: [] }).current.ratio).toBeNull();
  });
});
