import { describe, expect, it } from 'vitest';
import { runScenario } from './scenario';
import type { ScenarioInput } from './types';

/**
 * The 60,000-cylinder tracking deal (internal cost & margin sheet GMS-2026-INT-003), with costs
 * already landed in rand: USD × R18.00 × 1.11 on hardware, × R18.00 on services, 40% GM, rounded to R5.
 */
const L = 18 * 1.11;
const base: ScenarioInput = {
  type: 'SALE',
  termMonths: 36,
  lines: [
    { description: 'Tag', quantity: 60_000, unitCost: 4.8 * L, unitSalePrice: 160 },
    { description: 'Repeater LV', quantity: 600, unitCost: 11.94 * L, unitSalePrice: 400 },
    { description: 'Repeater HV', quantity: 120, unitCost: 24.96 * L, unitSalePrice: 830 },
    { description: 'Relay', quantity: 312, unitCost: 85 * L, unitSalePrice: 2830 },
    { description: 'Mobile relay', quantity: 150, unitCost: 52 * L, unitSalePrice: 1730 },
  ],
  services: [
    { description: 'Commissioning', kind: 'ONCE_OFF', quantity: 61_182, unitCost: 54, unitPrice: 90 },
    { description: 'Platform', kind: 'RECURRING', period: 'YEAR', quantity: 61_182, unitCost: 54, unitPrice: 90 },
    { description: 'Backhaul', kind: 'RECURRING', period: 'YEAR', quantity: 312, unitCost: 108, unitPrice: 180 },
    { description: 'Mobile cellular', kind: 'RECURRING', period: 'YEAR', quantity: 150, unitCost: 432, unitPrice: 720 },
  ],
  installationFee: 0,
  escalationPct: 0,
  platformFeeAnnual: 0,
  additionalCosts: [],
  discountRatePct: 12,
  funding: { type: 'OWN_CASH' },
};

describe('services and programme pricing', () => {
  it('reproduces the three-year programme of the cost & margin sheet', () => {
    const r = runScenario(base);
    expect(r.revenue.hardware).toBeCloseTo(16_588_440, 2);
    expect(r.revenue.annuity).toBeCloseTo(3 * 5_670_540, 2);
    expect(r.revenue.total).toBeCloseTo(33_600_060, 2);
    expect(r.costs.total).toBeCloseTo(20_153_734, -1);
    expect(r.costs.services).toBeCloseTo(3_303_828 + 3 * 3_402_324, 2);
    expect(r.grossProfit.total).toBeCloseTo(13_446_326, -1);
    expect(r.grossMargin.total).toBeCloseTo(0.4, 3);
    expect(r.units).toBe(61_182);
    // MRR includes recurring services at a twelfth of the annual charge.
    expect(r.mrr).toBeCloseTo(5_670_540 / 12, 4);
  });

  it('bills yearly services in advance and costs them the same way', () => {
    const r = runScenario(base);
    expect(r.months[0]!.inflowAnnuity).toBeCloseTo(5_670_540, 2);
    expect(r.months[12]!.inflowAnnuity).toBeCloseTo(5_670_540, 2);
    expect(r.months[24]!.outflowServices).toBeCloseTo(3_402_324, 2);
    expect(r.months[36]!.inflowAnnuity).toBe(0);
  });

  it('splits capital across customer milestones and supplier payments across theirs', () => {
    const r = runScenario({ ...base, capitalSchedule: [{ month: 0, pct: 50 }, { month: 2, pct: 50 }], supplierSchedule: [{ month: 0, pct: 100 }] });
    expect(r.months[0]!.inflowHardware).toBeCloseTo(16_588_440 / 2, 2);
    expect(r.months[2]!.inflowHardware).toBeCloseTo(16_588_440 / 2, 2);
    const late = runScenario({ ...base, supplierSchedule: [{ month: 1, pct: 100 }] });
    expect(late.months[0]!.outflowHardwarePurchase).toBe(0);
    expect(late.months[1]!.outflowHardwarePurchase).toBeCloseTo(r.costs.hardware, 4);
  });

  it('rejects schedules that do not add up to 100%', () => {
    expect(() => runScenario({ ...base, capitalSchedule: [{ month: 0, pct: 50 }] })).toThrow(/100%/);
  });

  it('charges a rental subscription all-in: services are costed but not billed', () => {
    const r = runScenario({ ...base, type: 'RENTAL', lines: base.lines.map((l) => ({ ...l, unitSalePrice: 0 })), subscription: { description: 'Per cylinder', quantity: 60_000, monthlyRate: 16.5 } });
    expect(r.revenue.total).toBeCloseTo(35_640_000, 2);
    expect(r.revenue.hardware).toBe(0);
    expect(r.costs.total).toBeCloseTo(20_153_734, -1);
    expect(r.mrr).toBeCloseTo(990_000, 4);
    // Day-one cash out: hardware plus commissioning plus the first year of platform and connectivity.
    expect(r.months[0]!.outflow).toBeCloseTo(9_946_762 + 3_402_324, -1);
  });

  it('escalates recurring prices and costs on each anniversary', () => {
    const r = runScenario({ ...base, escalationPct: 6, costEscalationPct: 4 });
    expect(r.months[12]!.inflowAnnuity).toBeCloseTo(5_670_540 * 1.06, 2);
    expect(r.months[24]!.outflowServices).toBeCloseTo(3_402_324 * 1.04 * 1.04, 2);
  });

  it('pro-rates a final part-year and bills monthly services in arrears', () => {
    const r = runScenario({ ...base, termMonths: 18, services: [{ description: 'Platform', kind: 'RECURRING', period: 'YEAR', quantity: 10, unitCost: 60, unitPrice: 120 }, { description: 'Support', kind: 'RECURRING', period: 'MONTH', quantity: 10, unitCost: 5, unitPrice: 10 }] });
    expect(r.months[12]!.inflowAnnuity).toBeCloseTo(600 + 100, 6);
    expect(r.months[1]!.inflowAnnuity).toBeCloseTo(100, 6);
    expect(r.months[0]!.inflowAnnuity).toBeCloseTo(1200, 6);
  });

  it('adds once-off services to the instalment balance on a custom schedule', () => {
    const r = runScenario({ ...base, type: 'CUSTOM', custom: { depositPct: 100, instalments: 0, frequencyMonths: 1, annualRatePct: 0, deferredStartMonths: 0 } });
    expect(r.months[0]!.inflowHardware).toBeCloseTo(16_588_440, 2);
  });
});

describe('phased rollout', () => {
  const rollout = { waves: [{ month: 0, pct: 10 }, { month: 6, pct: 40 }, { month: 12, pct: 50 }], activationLagMonths: 2 };

  it('keeps term totals but moves them in time, each wave running the full term from go-live', () => {
    const flat = runScenario(base);
    const r = runScenario({ ...base, rollout });
    expect(r.revenue.total).toBeCloseTo(flat.revenue.total, 2);
    expect(r.costs.total).toBeCloseTo(flat.costs.total, 2);
    expect(r.horizonMonths).toBe(12 + 2 + 36);
    // Hardware is bought per wave at its order month.
    expect(r.months[0]!.outflowHardwarePurchase).toBeCloseTo(flat.costs.hardware * 0.1, 4);
    expect(r.months[6]!.outflowHardwarePurchase).toBeCloseTo(flat.costs.hardware * 0.4, 4);
    // Commissioning and the first year of recurring charges fall at go-live.
    expect(r.months[2]!.outflowServices).toBeCloseTo((3_303_828 + 3_402_324) * 0.1, 2);
    expect(r.months[2]!.inflowAnnuity).toBeCloseTo(5_670_540 * 0.1, 2);
    expect(r.months[0]!.inflowAnnuity).toBe(0);
  });

  it('applies customer and supplier milestones from each wave’s order month', () => {
    const r = runScenario({ ...base, rollout, capitalSchedule: [{ month: 0, pct: 50 }, { month: 2, pct: 50 }], supplierSchedule: [{ month: 1, pct: 100 }] });
    expect(r.months[6]!.inflowHardware).toBeCloseTo(16_588_440 * 0.4 * 0.5, 2);
    expect(r.months[8]!.inflowHardware).toBeCloseTo(16_588_440 * 0.4 * 0.5, 2);
    expect(r.months[7]!.outflowHardwarePurchase).toBeCloseTo(r.costs.hardware * 0.4, 4);
  });

  it('cuts the cash a subscription needs up front', () => {
    const rental: ScenarioInput = { ...base, type: 'RENTAL', lines: base.lines.map((l) => ({ ...l, unitSalePrice: 0 })), subscription: { description: 'Per cylinder', quantity: 60_000, monthlyRate: 16.5 } };
    const flat = runScenario(rental);
    const phased = runScenario({ ...rental, rollout });
    expect(phased.peakCashRequirement).toBeLessThan(flat.peakCashRequirement * 0.8);
    expect(phased.revenue.total).toBeCloseTo(35_640_000, 2);
  });

  it('draws funder finance per wave', () => {
    const funded = runScenario({ ...base, type: 'RENTAL', funding: { type: 'FUNDER', fundedPct: 100, depositPct: 0, annualRatePct: 12, termMonths: 24, balloonPct: 0, upfrontFee: 0 }, rollout: { waves: [{ month: 0, pct: 50 }, { month: 12, pct: 50 }], activationLagMonths: 0 } });
    expect(funded.funderSchedule![0]!.month).toBe(1);
    expect(funded.funderSchedule!.at(-1)!.month).toBe(36);
    expect(funded.months[0]!.outflowHardwarePurchase).toBe(0);
  });

  it('rejects waves that do not add up', () => {
    expect(() => runScenario({ ...base, rollout: { waves: [{ month: 0, pct: 60 }], activationLagMonths: 0 } })).toThrow(/100%/);
  });

  describe('per-line timing', () => {
    // Infrastructure (repeaters, relays) and its backhaul go in with the first wave, two months ahead.
    const infra = { mode: 'FIRST' as const, leadMonths: 2 };
    const staged: ScenarioInput = {
      ...base,
      rollout: { waves: [{ month: 2, pct: 10 }, { month: 6, pct: 40 }, { month: 12, pct: 50 }], activationLagMonths: 2 },
      lines: base.lines.map((l) => (l.description === 'Tag' ? l : { ...l, rolloutTiming: infra })),
      services: base.services!.map((sv) => (sv.description === 'Backhaul' ? { ...sv, rolloutTiming: infra } : sv)),
    };
    const tags = 60_000 * 4.8 * L;
    const infraCost = base.lines.slice(1).reduce((t, l) => t + l.quantity * l.unitCost, 0);

    it('orders the infrastructure in full ahead of the first wave and the tags with each wave', () => {
      const r = runScenario(staged);
      expect(r.months[0]!.outflowHardwarePurchase).toBeCloseTo(infraCost, 4);
      expect(r.months[2]!.outflowHardwarePurchase).toBeCloseTo(tags * 0.1, 4);
      expect(r.months[6]!.outflowHardwarePurchase).toBeCloseTo(tags * 0.4, 4);
      // All backhaul starts at the infrastructure's go-live (month 2); the first tags go live at month 4.
      expect(r.months[2]!.outflowServices).toBeCloseTo(312 * 108, 2);
      expect(r.months[4]!.outflowServices).toBeCloseTo((3_303_828 + 61_182 * 54 + 150 * 432) * 0.1, 2);
    });

    it('keeps term totals and bills capital when each line ships', () => {
      const flat = runScenario(base);
      const r = runScenario({ ...staged, capitalSchedule: [{ month: 0, pct: 100 }] });
      expect(r.revenue.total).toBeCloseTo(flat.revenue.total, 2);
      expect(r.costs.total).toBeCloseTo(flat.costs.total, 2);
      const infraPrice = 600 * 400 + 120 * 830 + 312 * 2830 + 150 * 1730;
      expect(r.months[0]!.inflowHardware).toBeCloseTo(infraPrice, 2);
    });

    it('moves a line later with a negative shift and never before month 0', () => {
      const late = runScenario({ ...base, rollout: { waves: [{ month: 0, pct: 100 }], activationLagMonths: 0 }, lines: [{ ...base.lines[0]!, rolloutTiming: { mode: 'WAVES', leadMonths: -3 } }] });
      expect(late.months[3]!.outflowHardwarePurchase).toBeCloseTo(tags, 4);
      const early = runScenario({ ...base, rollout: { waves: [{ month: 1, pct: 100 }], activationLagMonths: 0 }, lines: [{ ...base.lines[0]!, rolloutTiming: { mode: 'WAVES', leadMonths: 5 } }] });
      expect(early.months[0]!.outflowHardwarePurchase).toBeCloseTo(tags, 4);
      expect(early.warnings.join(' ')).toMatch(/before month 0/);
    });

    it('times the subscription on its own', () => {
      const rental: ScenarioInput = { ...base, type: 'RENTAL', lines: base.lines.map((l) => ({ ...l, unitSalePrice: 0 })), services: [], rollout: { waves: [{ month: 2, pct: 50 }, { month: 8, pct: 50 }], activationLagMonths: 1 } };
      const sub = { description: 'Per cylinder', quantity: 60_000, monthlyRate: 16.5 };
      const withWaves = runScenario({ ...rental, subscription: sub });
      // Default: half the fee from each wave's go-live (months 3 and 9), billed in arrears.
      expect(withWaves.months[4]!.inflowAnnuity).toBeCloseTo(990_000 * 0.5, 4);
      expect(withWaves.months[10]!.inflowAnnuity).toBeCloseTo(990_000, 4);
      // All billed from the first go-live (e.g. a minimum commitment), and the same a month earlier.
      const first = runScenario({ ...rental, subscription: { ...sub, rolloutTiming: { mode: 'FIRST', leadMonths: 0 } } });
      expect(first.months[4]!.inflowAnnuity).toBeCloseTo(990_000, 4);
      expect(first.revenue.total).toBeCloseTo(35_640_000, 2);
      const later = runScenario({ ...rental, subscription: { ...sub, rolloutTiming: { mode: 'WAVES', leadMonths: -3 } } });
      expect(later.months[4]!.inflowAnnuity).toBe(0);
      expect(later.months[7]!.inflowAnnuity).toBeCloseTo(990_000 * 0.5, 4);
      expect(later.horizonMonths).toBe(withWaves.horizonMonths + 3);
    });

    it('gives each line its own go-live lag', () => {
      // Relays live a month after ordering; tags take three to fit across the cylinders. Rollout default: 2.
      const r = runScenario({
        ...base,
        rollout: { waves: [{ month: 0, pct: 100 }], activationLagMonths: 2 },
        lines: base.lines.map((l) => (l.description === 'Relay' ? { ...l, rolloutTiming: { mode: 'WAVES' as const, leadMonths: 0, lagMonths: 1 } } : l.description === 'Tag' ? { ...l, rolloutTiming: { mode: 'WAVES' as const, leadMonths: 0, lagMonths: 3 } } : l)),
        services: base.services!.map((sv) => (sv.description === 'Backhaul' ? { ...sv, rolloutTiming: { mode: 'WAVES' as const, leadMonths: 0, lagMonths: 1 } } : sv)),
      });
      // All hardware is still bought at month 0; backhaul (relays) bills from month 1, the rest from month 2.
      expect(r.months[0]!.outflowHardwarePurchase).toBeCloseTo(r.costs.hardware, 4);
      expect(r.months[1]!.inflowAnnuity).toBeCloseTo(312 * 180, 4);
      expect(r.months[2]!.inflowAnnuity).toBeCloseTo(5_670_540 - 312 * 180, 2);
      expect(r.revenue.total).toBeCloseTo(runScenario(base).revenue.total, 2);
      expect(() => runScenario({ ...base, rollout: { waves: [{ month: 0, pct: 100 }], activationLagMonths: 2 }, lines: [{ ...base.lines[0]!, rolloutTiming: { mode: 'WAVES', leadMonths: 0, lagMonths: 30 } }] })).toThrow(/Go-live lag/);
    });

    it('ignores line timing without a rollout', () => {
      const r = runScenario({ ...base, lines: base.lines.map((l) => ({ ...l, rolloutTiming: { mode: 'WAVES' as const, leadMonths: -6 } })) });
      expect(r.months[0]!.outflowHardwarePurchase).toBeCloseTo(runScenario(base).costs.hardware, 4);
    });
  });
});
