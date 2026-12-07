import { describe, expect, it } from 'vitest';
import { compareClosing, comparePriority, flagsFor, needsAttention, stageStep, type PriorityInput } from './priority';

const deal = (p: Partial<PriorityInput> = {}): PriorityInput => ({ stage: 'PROPOSED', tcv: 100, weighted: 40, closeDate: '2027-01-10', closePast: false, nextAction: 'Call', overdue: false, daysInStage: 3, stalled: false, costConfirmed: null, structure: 'Sale', updated: '2026-12-01', ...p });

describe('deal flags', () => {
  it('flags overdue actions, passed close dates, missing actions and stalls, most urgent first', () => {
    const f = flagsFor(deal({ overdue: true, closePast: true, nextAction: null, stalled: true, daysInStage: 45 }));
    expect(f.map((x) => x.key)).toEqual(['overdue', 'closePast', 'noAction', 'stalled']);
    expect(f[3]!.label).toBe('45 days in stage');
  });
  it('flags unconfirmed opportunity-model costs and missing value, without calling them urgent', () => {
    const d = deal({ costConfirmed: 0, tcv: 0, weighted: 0 });
    expect(flagsFor(d).map((x) => x.key)).toEqual(['unpriced', 'costs']);
    expect(needsAttention(d)).toBe(false);
  });
  it('leaves closed deals alone', () => {
    expect(flagsFor(deal({ stage: 'SIGNED', overdue: true }))).toEqual([]);
    expect(flagsFor(deal({ stage: 'LOST', nextAction: null }))).toEqual([]);
  });
});

describe('ranking', () => {
  it('puts open deals first, then the highest weighted value', () => {
    const rows = [deal({ weighted: 10 }), deal({ stage: 'SIGNED', weighted: 999 }), deal({ weighted: 50 })];
    expect(rows.sort(comparePriority).map((r) => r.weighted)).toEqual([50, 10, 999]);
  });
  it('sorts by close date with undated deals last', () => {
    const rows = [deal({ closeDate: null }), deal({ closeDate: '2027-03-01' }), deal({ closeDate: '2026-12-20' })];
    expect(rows.sort(compareClosing).map((r) => r.closeDate)).toEqual(['2026-12-20', '2027-03-01', null]);
  });
  it('numbers the stages', () => {
    expect(stageStep('LEAD')).toBe(1);
    expect(stageStep('SIGNED')).toBe(9);
    expect(stageStep('LOST')).toBe(0);
  });
});
