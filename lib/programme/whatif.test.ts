import { describe, expect, it } from 'vitest';
import { applyOverrides, parseProgramme, runProgramme } from './index';
import { ALL_PROGRAMMES } from './fixtures';
import { applyWhatIf, currentRentalShare, defaultRent, NO_CHANGE, overridesBetween, supplyShape, type WhatIf } from './whatif';

const prog = (k: keyof typeof ALL_PROGRAMMES) => parseProgramme(ALL_PROGRAMMES[k]!.programme);
const w = (patch: Partial<WhatIf>): WhatIf => ({ ...NO_CHANGE, ...patch });

describe('what if', () => {
  it('leaves the model alone when nothing changes', () => {
    const p = prog('fidelity');
    expect(applyWhatIf(p, NO_CHANGE)).toBe(p);
  });

  it('scales volume', () => {
    const p = prog('fidelity');
    const base = runProgramme(p);
    const double = runProgramme(applyWhatIf(p, w({ volumePct: 200 })));
    expect(double.metrics.units).toBeCloseTo(base.metrics.units * 2);
  });

  it('turns a sale-only model into rental with a rented twin', () => {
    const p = prog('fidelity');
    expect(supplyShape(p)).toBe('SALE_ONLY');
    const q = applyWhatIf(p, w({ supply: 'RENTAL', rentalTermMonths: 36 }));
    const twin = q.streams.find((s) => s.key === 'button-rent');
    expect(twin?.type).toBe('UNIT_RENTAL');
    if (twin?.type === 'UNIT_RENTAL') expect(twin.monthlyRent).toBe(defaultRent(1438.07, 36));
    const sale = q.streams.find((s) => s.key === 'button');
    expect(sale?.type === 'UNIT_SALE' && sale.sharePct).toBe(0);
    const r = runProgramme(q);
    expect(r.book).not.toBeNull();
  });

  it('switches a model that has both routes by share', () => {
    const p = prog('amadlozi');
    expect(supplyShape(p)).toBe('BOTH');
    expect(currentRentalShare(p)).toBe(100);
    const q = applyWhatIf(p, w({ supply: 'SALE' }));
    const share = (k: string) => q.streams.find((s) => s.key === k && 'sharePct' in s) as { sharePct: number };
    expect(share('kit-sale').sharePct).toBe(100);
    expect(share('kit-rental').sharePct).toBe(0);
    const mix = applyWhatIf(p, w({ supply: 'MIX', rentalSharePct: 30 }));
    expect((mix.streams.find((s) => s.key === 'kit-rental') as { sharePct: number }).sharePct).toBe(30);
  });

  it('moves price and cost, holding margin-priced streams at their price', () => {
    const p = prog('netstream');
    const before = runProgramme(p).streams.find((s) => s.key === 'tag')!;
    const q = applyWhatIf(p, w({ cost: { tag: 10 } }));
    const after = runProgramme(q).streams.find((s) => s.key === 'tag')!;
    expect(after.revenue).toBeCloseTo(before.revenue);
    expect(after.cost).toBeCloseTo(before.cost * 1.1);
    const dearer = runProgramme(applyWhatIf(p, w({ price: { tag: 10 } }))).streams.find((s) => s.key === 'tag')!;
    expect(dearer.revenue).toBeCloseTo(before.revenue * 1.1, -2);
  });

  it('shifts timing within the horizon', () => {
    const p = prog('fidelity');
    const q = applyWhatIf(p, w({ shiftMonths: 6 }));
    expect(q.rollout.phases[1]!.startMonth).toBe(p.rollout.phases[1]!.startMonth + 6);
    const early = applyWhatIf(p, w({ shiftMonths: -24 }));
    expect(early.rollout.phases.every((ph) => ph.startMonth >= 1)).toBe(true);
  });

  it('round-trips through case overrides', () => {
    for (const k of Object.keys(ALL_PROGRAMMES) as (keyof typeof ALL_PROGRAMMES)[]) {
      const p = prog(k);
      for (const what of [w({ volumePct: 150, price: { [p.streams[1]!.key]: 5 } }), w({ supply: 'RENTAL', shiftMonths: 3 }), w({ enabled: { [p.streams[0]!.key]: false } })]) {
        const adjusted = applyWhatIf(p, what);
        const back = applyOverrides(p, overridesBetween(p, adjusted));
        expect(runProgramme(back).totals.cashProfit).toBeCloseTo(runProgramme(adjusted).totals.cashProfit, 0);
      }
    }
  });
});

describe('describeChanges', () => {
  it('lists each change in words and undoes one at a time', async () => {
    const { describeChanges, NO_CHANGE } = await import('./whatif');
    const { ALL_PROGRAMMES } = await import('./fixtures');
    const { parseProgramme } = await import('./analysis');
    const p = parseProgramme(ALL_PROGRAMMES.amadlozi!.programme);
    const first = p.streams[0]!;
    const w = { ...NO_CHANGE, supply: 'SALE' as const, volumePct: 125, shiftMonths: -2, price: { [first.key]: 10 }, enabled: { [first.key]: false } };
    const c = describeChanges(p, w);
    expect(c.map((x) => x.label)).toEqual(['Sold, not rented', 'Volume +25%', 'Starts 2 months sooner', `${first.label}: price +10%`, `Dropped: ${first.label}`]);
    const undone = c.find((x) => x.id === 'volume')!.undo(w);
    expect(undone.volumePct).toBe(100);
    expect(undone.supply).toBe('SALE');
    expect(describeChanges(p, NO_CHANGE)).toEqual([]);
  });
});
