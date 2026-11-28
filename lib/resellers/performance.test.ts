import { describe, expect, it } from 'vitest';
import { computePerformance, mrrInForce, periodRange, type PerfDeal } from './performance';

const deal = (o: Partial<PerfDeal>): PerfDeal => ({ channelKey: 'r1', stage: 'SIGNED', signedAt: '2026-10-01T00:00:00Z', lapsedAt: null, closedAt: '2026-10-01T00:00:00Z', reachedProposed: true, lastActivityAt: '2026-10-01T00:00:00Z', structure: 'RENTAL', revenue: { hardware: 0, annuity: 36_000 }, gp: { hardware: 0, annuity: 12_000 }, mrr: 1000, units: 10, contractStart: '2026-10', termMonths: 36, ...o });
const ch = { key: 'r1', label: 'SecureLine', status: 'ACTIVE', volumeTargetUnits: 100, annuityTargetMrr: 5000 };
const base = { channels: [ch], from: '2026-01-01', to: '2026-11-28', today: '2026-11-28', coverage: new Map([['r1', 800], ['direct', 3200]]) };

describe('reseller performance (bookings basis)', () => {
  it('splits revenue, GP and margin into hardware and annuity for deals signed in the period', () => {
    const sale = deal({ structure: 'SALE', revenue: { hardware: 50_000, annuity: 7_920 }, gp: { hardware: 15_000, annuity: 7_920 }, mrr: 220, units: 20 });
    const old = deal({ signedAt: '2025-06-01T00:00:00Z', closedAt: '2025-06-01T00:00:00Z', contractStart: '2025-06' });
    const [r] = computePerformance({ ...base, deals: [deal({}), sale, old] });
    expect(r!.bookings).toBe(2);
    expect(r!.revenue).toEqual({ hardware: 50_000, annuity: 43_920, total: 93_920 });
    expect(r!.gp.total).toBe(34_920);
    expect(r!.margin.hardware).toBeCloseTo(0.3);
    expect(r!.annuityShare).toBeCloseTo(43_920 / 93_920);
    expect(r!.units).toEqual({ sold: 20, onAnnuity: 10 });
    expect(r!.mix).toEqual({ sale: 1, rental: 1, custom: 0 });
    expect(r!.avgDealSize).toBe(46_960);
    expect(r!.coverage.share).toBeCloseTo(0.2);
  });
  it('win rate counts proposed deals won or lost in the period', () => {
    const lost = deal({ stage: 'LOST', signedAt: null, contractStart: null });
    const neverProposed = deal({ stage: 'LOST', signedAt: null, reachedProposed: false, contractStart: null });
    const [r] = computePerformance({ ...base, deals: [deal({}), lost, neverProposed] });
    expect(r!.winRate).toBe(0.5);
    expect(r!.closed).toBe(2);
  });
  it('contracted MRR book, lapses and targets', () => {
    const lapsedDeal = deal({ stage: 'LAPSED', lapsedAt: '2026-11-10T00:00:00Z' });
    const [r] = computePerformance({ ...base, deals: [deal({}), lapsedDeal] });
    expect(r!.mrrBook).toBe(1000);
    expect(r!.lapses).toEqual({ count: 1, mrr: 1000 });
    expect(r!.targets.units12m).toBe(20);
    expect(r!.targets.volumePct).toBeCloseTo(0.2);
    expect(r!.targets.annuityPct).toBeCloseTo(0.2);
    expect(r!.flags).toContain('BELOW_TARGET');
    expect(r!.trend.at(-1)).toEqual({ month: '2026-11', mrr: 1000 });
    expect(r!.trend.at(-2)).toEqual({ month: '2026-10', mrr: 2000 });
  });
  it('flags inactive and falling annuity share', () => {
    const prevRental = deal({ signedAt: '2025-03-01T00:00:00Z', closedAt: '2025-03-01T00:00:00Z', lastActivityAt: '2025-03-01T00:00:00Z' });
    const nowSale = deal({ signedAt: '2026-03-01T00:00:00Z', closedAt: '2026-03-01T00:00:00Z', lastActivityAt: '2026-03-01T00:00:00Z', structure: 'SALE', revenue: { hardware: 50_000, annuity: 0 } });
    const [r] = computePerformance({ ...base, deals: [prevRental, nowSale] });
    expect(r!.flags).toEqual(expect.arrayContaining(['INACTIVE', 'FALLING_ANNUITY_SHARE']));
  });
  it('MRR in force respects term and start', () => {
    const d = deal({ contractStart: '2024-01', termMonths: 12 });
    expect(mrrInForce(d, '2024-12')).toBe(1000);
    expect(mrrInForce(d, '2025-01')).toBe(0);
  });
  it('period ranges', () => {
    expect(periodRange('ytd', '2026-11-28')).toEqual({ from: '2026-01-01', to: '2026-11-28' });
    expect(periodRange('12m', '2026-11-28').from).toBe('2025-11-29');
  });
});
