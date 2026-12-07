import { describe, expect, it } from 'vitest';
import { runScenario } from '@/lib/engine';
import { isDefaultTiming, newScenarioDraft, scenarioDraftSchema, toEngineInput, type LineDraft, type ScenarioDraft, type ServiceDraft } from './scenario';
import { compareRollout, rolloutPreset, rolloutTimeline, stagedItems, costSheet, fxSensitivity, priceFromMargin, resolveDraft, scaleBands, solveSubscriptionRate, worksheetIssues } from './worksheet';

/**
 * The smart cylinder tracking deal as it would be entered: dollar costs, a sizing footprint
 * (cylinders, garages, plants, vehicles), quantities that follow it and prices from a 40% margin.
 * Every expectation is a figure from the internal cost & margin sheet GMS-2026-INT-003.
 */
const margin = { mode: 'MARGIN', marginPct: null } as const;
const hw = (key: string, description: string, usd: number, qty: LineDraft['qty']): LineDraft => ({ key, productId: null, description, quantity: 0, unitCost: 0, unitSalePrice: 0, monthlyFee: 0, qty, cost: { currency: 'USD', usd, landed: true }, price: margin });
const svc = (key: string, description: string, kind: ServiceDraft['kind'], usd: number, qty: ServiceDraft['qty']): ServiceDraft => ({ key, description, kind, period: 'YEAR', quantity: 0, qty, unitCost: 0, cost: { currency: 'USD', usd, landed: false }, unitPrice: 0, price: margin, tbc: false });

function cylinderDeal(type: ScenarioDraft['type'] = 'SALE'): ScenarioDraft {
  const d = newScenarioDraft('s1', type, { discountRatePct: 12, escalationPct: 0, platformFeeAnnual: 0 });
  return resolveDraft({
    ...d,
    escalationPct: 0,
    worksheet: {
      fxRate: 18,
      landedFactor: 1.11,
      targetMarginPct: 40,
      roundTo: 5,
      drivers: [
        { key: 'cyl', label: 'Cylinders', value: 60_000 },
        { key: 'gar', label: 'Garages', value: 300 },
        { key: 'veh', label: 'Vehicles', value: 150 },
        { key: 'pla', label: 'Plants', value: 3 },
      ],
      bands: { driver: 'cyl', rows: [{ value: 20_000, marginPct: 55 }, { value: 40_000, marginPct: 47.5 }, { value: 60_000, marginPct: 40 }] },
    },
    lines: [
      hw('tag', 'RAMAC HOP Tag', 4.8, { mode: 'DRIVER', driver: 'cyl', per: 1 }),
      hw('rlv', 'HOP Repeater — Low Vol', 11.94, { mode: 'DRIVER', driver: 'gar', per: 2 }),
      hw('rhv', 'HOP Repeater — High Vol', 24.96, { mode: 'DRIVER', driver: 'pla', per: 40 }),
      // 1 per garage + 4 per plant: entered as a fixed 312 here, the way a user would override it.
      { ...hw('rel', 'HOP Relay', 85, { mode: 'FIXED' }), quantity: 312 },
      hw('mob', 'HOP Mobile Relay', 52, { mode: 'DRIVER', driver: 'veh', per: 1 }),
    ],
    services: [
      svc('com', 'Commissioning', 'ONCE_OFF', 3, { mode: 'LINES', lines: [], per: 1 }),
      svc('plat', 'Platform network service', 'RECURRING', 3, { mode: 'LINES', lines: [], per: 1 }),
      svc('back', 'Fixed cellular backhaul', 'RECURRING', 6, { mode: 'LINES', lines: ['rel'], per: 1 }),
      svc('cell', 'Mobile cellular + geolocation', 'RECURRING', 24, { mode: 'LINES', lines: ['mob'], per: 1 }),
      { ...svc('inst', 'Garage installation', 'ONCE_OFF', 0, { mode: 'DRIVER', driver: 'gar', per: 1 }), tbc: true },
    ],
  });
}

describe('worksheet resolution', () => {
  it('rounds margin prices to the nearest R5', () => {
    expect(priceFromMargin(95.904, 40, 5)).toBe(160);
    expect(priceFromMargin(238.5612, 40, 5)).toBe(400);
    expect(priceFromMargin(498.7008, 40, 5)).toBe(830);
    expect(priceFromMargin(100, 40, 0)).toBeCloseTo(166.67, 2);
  });

  it('derives quantities, landed costs and prices from the rules', () => {
    const d = cylinderDeal();
    const by = (k: string) => d.lines.find((l) => l.key === k)!;
    expect(by('tag')).toMatchObject({ quantity: 60_000, unitSalePrice: 160 });
    expect(by('tag').unitCost).toBeCloseTo(95.904, 6);
    expect(by('rlv')).toMatchObject({ quantity: 600, unitSalePrice: 400 });
    expect(by('rhv')).toMatchObject({ quantity: 120, unitSalePrice: 830 });
    expect(by('rel')).toMatchObject({ quantity: 312, unitSalePrice: 2830 });
    expect(by('mob')).toMatchObject({ quantity: 150, unitSalePrice: 1730 });
    const s = (k: string) => d.services.find((x) => x.key === k)!;
    expect(s('com')).toMatchObject({ quantity: 61_182, unitCost: 54, unitPrice: 90 });
    expect(s('back')).toMatchObject({ quantity: 312, unitCost: 108, unitPrice: 180 });
    expect(s('cell')).toMatchObject({ quantity: 150, unitCost: 432, unitPrice: 720 });
    expect(scenarioDraftSchema.safeParse(d).success).toBe(true);
  });

  it('is idempotent', () => {
    const d = cylinderDeal();
    expect(resolveDraft(d)).toEqual(d);
  });
});

describe('cost & margin sheet', () => {
  it('matches the 60,000-cylinder sheet', () => {
    const s = costSheet(cylinderDeal());
    expect(s.devices).toBe(61_182);
    expect(s.hardware.cost).toBeCloseTo(6_642_934, -1);
    expect(s.hardware.sell).toBe(11_082_060);
    expect(s.onceOff.sell).toBe(5_506_380);
    expect(s.capital.sell).toBe(16_588_440);
    expect(s.capital.cost).toBeCloseTo(9_946_762, -1);
    expect(s.recurring.cost).toBeCloseTo(3_402_324, 4);
    expect(s.recurring.sell).toBeCloseTo(5_670_540, 4);
    const y3 = s.programme.find((p) => p.years === 3)!;
    const y5 = s.programme.find((p) => p.years === 5)!;
    expect(y3.sell).toBeCloseTo(33_600_060, 4);
    expect(y3.gp).toBeCloseTo(13_446_326, -1);
    expect(y5.sell).toBeCloseTo(44_941_140, 4);
    expect(y5.gp).toBeCloseTo(17_982_758, -1);
    expect(s.perDriver!.capital).toBeCloseTo(276.47, 2);
    expect(s.tbc).toEqual(['Garage installation']);
  });

  it('feeds the engine with the same numbers (TBC lines left out)', () => {
    const r = runScenario(toEngineInput(cylinderDeal()));
    expect(r.revenue.total).toBeCloseTo(33_600_060, 2);
    expect(r.grossProfit.total).toBeCloseTo(13_446_326, -1);
  });

  it('prices the scale bands of Appendix A', () => {
    const b = scaleBands(cylinderDeal());
    expect(b.map((x) => x.devices)).toEqual([21_182, 41_182, 61_182]);
    expect(b.map((x) => x.capital.sell)).toEqual([8_817_340, 13_417_430, 16_588_440]);
    expect(b[0]!.capital.gp).toBeCloseTo(4_866_738, -1);
    expect(b[0]!.recurring.sell).toBeCloseTo(2_760_720, 4);
    expect(b[0]!.recurring.gp).toBeCloseTo(1_518_396, -1);
    expect(b[1]!.programme.find((p) => p.years === 3)!.sell).toBeCloseTo(26_952_890, 4);
    expect(b[1]!.programme.find((p) => p.years === 5)!.gp).toBeCloseTo(17_416_228, -1);
    expect(Math.round(b[0]!.capitalPerUnit!)).toBe(441);
  });

  it('shows what a rand move does with prices held', () => {
    const rows = fxSensitivity(cylinderDeal(), [-10, 0, 10]);
    expect(rows[1]!.capital.sell).toBe(16_588_440);
    expect(rows[2]!.capital.sell).toBe(16_588_440);
    expect(rows[2]!.capital.cost).toBeCloseTo(9_946_762 * 1.1, -1);
    expect(rows[2]!.capital.gm!).toBeLessThan(0.4);
    expect(rows[0]!.capital.gm!).toBeGreaterThan(0.4);
  });
});

describe('subscription', () => {
  const rental = () => {
    const d = cylinderDeal('RENTAL');
    return resolveDraft({ ...d, subscription: { enabled: true, label: 'Per cylinder', qty: { mode: 'DRIVER', driver: 'cyl', per: 1 }, quantity: 0, monthlyRate: 16.5 } });
  };

  it('recovers R 35.64 m over 36 months against a R 33.6 m capital route', () => {
    const s = costSheet(rental());
    const p = s.subscription!.programme.find((x) => x.years === 3)!;
    expect(p.recovered).toBeCloseTo(35_640_000, 4);
    expect(p.capitalRoute).toBeCloseTo(33_600_060, 4);
    const r = runScenario(toEngineInput(rental()));
    expect(r.revenue.total).toBeCloseTo(35_640_000, 2);
  });

  it('solves the rate for a target margin', () => {
    const d = rental();
    const rate = solveSubscriptionRate(d, { kind: 'MARGIN', pct: 40 })!;
    // 20,153,734 / 0.6 / (60,000 × 36) ≈ R 15.55
    expect(rate).toBeCloseTo(15.56, 2);
    const r = runScenario(toEngineInput({ ...d, subscription: { ...d.subscription, monthlyRate: rate } }));
    expect(r.grossMargin.total!).toBeGreaterThanOrEqual(0.4);
    const irrRate = solveSubscriptionRate(d, { kind: 'IRR', pct: 25 })!;
    const atIrr = runScenario(toEngineInput({ ...d, subscription: { ...d.subscription, monthlyRate: irrRate } }));
    expect(atIrr.irr!).toBeGreaterThanOrEqual(0.25);
    const below = runScenario(toEngineInput({ ...d, subscription: { ...d.subscription, monthlyRate: irrRate - 0.02 } }));
    expect(below.irr!).toBeLessThan(0.25);
  });
});

describe('issues', () => {
  it('flags removed drivers and milestones that do not add up', () => {
    const d = cylinderDeal();
    const broken = { ...d, worksheet: { ...d.worksheet, drivers: d.worksheet.drivers.filter((x) => x.key !== 'gar') }, capitalSchedule: [{ month: 0, pct: 50 }] };
    const issues = worksheetIssues(broken);
    expect(issues.some((i) => i.includes('Repeater — Low Vol'))).toBe(true);
    expect(issues.some((i) => i.includes('50%'))).toBe(true);
    // The quantity is kept rather than zeroed.
    expect(resolveDraft(broken).lines.find((l) => l.key === 'rlv')!.quantity).toBe(600);
  });
});

describe('phased rollout', () => {
  const phased = () => {
    const d = cylinderDeal('RENTAL');
    return resolveDraft({ ...d, subscription: { enabled: true, label: 'Per cylinder', qty: { mode: 'DRIVER', driver: 'cyl', per: 1 }, quantity: 0, monthlyRate: 16.5 }, rollout: { enabled: true, activationLagMonths: 2, waves: rolloutPreset('PILOT_WAVES') } });
  };

  it('presets always add up to 100%', () => {
    for (const w of [rolloutPreset('PILOT_WAVES'), rolloutPreset('EVEN', { waves: 3, months: 12 }), rolloutPreset('EVEN', { waves: 7, months: 18 })]) expect(w.reduce((t, x) => t + x.pct, 0)).toBeCloseTo(100, 6);
    expect(rolloutPreset('EVEN', { waves: 3, months: 12 }).map((w) => w.month)).toEqual([0, 6, 12]);
  });

  it('lays out devices and capital per wave', () => {
    const t = rolloutTimeline(phased());
    expect(t.map((w) => w.label)).toEqual(['Pilot', 'Wave 1', 'Wave 2', 'Wave 3']);
    expect(t[0]).toMatchObject({ orderMonth: 2, liveMonth: 4, devices: Math.round(61_182 * 0.05) });
    expect(t.at(-1)!.cumulativeDevices).toBeCloseTo(61_182, -1);
    expect(t.reduce((s, w) => s + w.capital, 0)).toBeCloseTo(16_588_440, 2);
  });

  it('shows what phasing does to the cash need, with the same revenue', () => {
    const c = compareRollout(phased())!;
    expect(c.phased.peakCashRequirement).toBeLessThan(c.allAtOnce.peakCashRequirement);
    expect(c.phased.horizonMonths).toBe(14 + 2 + 36);
    expect(runScenario(toEngineInput(phased())).revenue.total).toBeCloseTo(35_640_000, 2);
    expect(compareRollout({ ...phased(), rollout: { ...phased().rollout, enabled: false } })).toBeNull();
  });

  it('stages infrastructure ahead of the tag waves', () => {
    const base = phased();
    const infra = { mode: 'FIRST' as const, leadMonths: 2 };
    const d = resolveDraft({ ...base, lines: base.lines.map((l, i) => (i === 0 ? l : { ...l, timing: infra })), services: base.services.map((sv) => (sv.key === 'back' ? { ...sv, timing: infra } : sv)) });
    const staged = stagedItems(d);
    expect(staged.filter((r) => r.kind === 'Hardware')).toHaveLength(base.lines.length - 1);
    expect(staged[0]).toMatchObject({ orderMonth: 0, liveMonth: 2, orders: 1 });
    // The waves now count only the tags.
    expect(rolloutTimeline(d).at(-1)!.cumulativeDevices).toBeCloseTo(base.lines[0]!.quantity, -1);
    // Infrastructure bought at month 0, before the pilot's tags at month 2.
    const r = runScenario(toEngineInput(d));
    expect(r.months[0]!.outflowHardwarePurchase).toBeGreaterThan(0);
    expect(r.revenue.total).toBeCloseTo(35_640_000, 2);
    expect(worksheetIssues(d)).toEqual([]);
    expect(worksheetIssues(resolveDraft({ ...d, lines: d.lines.map((l, i) => (i === 1 ? { ...l, timing: { mode: 'WAVES' as const, leadMonths: 6 } } : l)) })).join(' ')).toMatch(/before month 0/);
  });

  it('gives a line its own go-live lag', () => {
    const d = phased();
    const gw = resolveDraft({ ...d, lines: d.lines.map((l, i) => (i === 3 ? { ...l, timing: { mode: 'WAVES' as const, leadMonths: 0, lagMonths: 1 } } : l)) });
    // Pilot ordered month 2, rollout lag 2: this line goes live at month 3 instead of 4.
    expect(stagedItems(gw)).toEqual([expect.objectContaining({ kind: 'Hardware', orderMonth: 2, liveMonth: 3, orders: 4 })]);
    expect(isDefaultTiming({ mode: 'WAVES', leadMonths: 0 })).toBe(true);
    expect(isDefaultTiming({ mode: 'WAVES', leadMonths: 0, lagMonths: 2 })).toBe(false);
  });

  it('lists and checks the subscription’s own timing', () => {
    const d = phased();
    expect(stagedItems(d)).toEqual([]);
    const timed = resolveDraft({ ...d, subscription: { ...d.subscription, timing: { mode: 'FIRST', leadMonths: 0 } } });
    expect(stagedItems(timed)).toEqual([expect.objectContaining({ key: 'subscription', kind: 'Subscription', orderMonth: 2, liveMonth: 4, orders: 1 })]);
    expect(runScenario(toEngineInput(timed)).months[5]!.inflowAnnuity).toBeGreaterThan(runScenario(toEngineInput(d)).months[5]!.inflowAnnuity);
    expect(worksheetIssues(resolveDraft({ ...d, subscription: { ...d.subscription, timing: { mode: 'WAVES', leadMonths: 5 } } })).join(' ')).toMatch(/Per cylinder.*before month 0/);
    // Infrastructure ahead and the whole fee from the pilot: the cash flow changes sign many times,
    // which once sent the IRR solver to a spurious root near −100%.
    const infra = { mode: 'FIRST' as const, leadMonths: 2 };
    const staged = resolveDraft({ ...timed, lines: timed.lines.map((l, i) => (i === 0 || i === 4 ? l : { ...l, timing: infra })), services: timed.services.map((sv) => (sv.key === 'back' ? { ...sv, timing: infra } : sv)) });
    const r = runScenario(toEngineInput(staged));
    expect(r.irrStatus).toBe('OK');
    expect(r.irr!).toBeGreaterThan(1);
  });

  it('flags waves that do not add up', () => {
    const d = phased();
    expect(worksheetIssues({ ...d, rollout: { ...d.rollout, waves: [{ label: 'A', month: 0, pct: 60 }] } }).some((i) => i.includes('60%'))).toBe(true);
  });
});
