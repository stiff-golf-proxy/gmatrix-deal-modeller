/**
 * runScenario — turns one scenario's inputs into its month-by-month cash flow and headline metrics.
 *
 * Conventions (documented in docs/engine-assumptions.md — confirm with finance):
 *  - Month 0: hardware purchase, installation fee, once-off costs, funder deposit + fee, sale price
 *    (unless `salePaymentMonth` says otherwise), first platform fee and first annual costs.
 *  - Monthly fees: ARREARS → months 1…n (default); ADVANCE → months 0…n-1. Shifted by any deferral.
 *  - Escalation steps up every 12 billed months: fee × (1+e)^floor((k-1)/12) for billed month k.
 *  - Annual items (platform fee, annual costs) at months 0, 12, 24 … while < term.
 *  - Monthly additional costs: months 1…n. Per-unit = × total units across all lines.
 *  - Device cost attaches to the class of revenue it earns: HARDWARE on SALE/CUSTOM, ANNUITY on RENTAL.
 *    Funding cost (interest + fee) follows the device cost.
 *  - Funder repayments: level instalments in arrears, months 1…funder term, balloon with the last one.
 *  - Gross profit is economic (full device cost, all interest); cash flow reflects how it was funded.
 *  - Services: once-off prices bill with the hardware, costs at month 0 (class follows the device
 *    cost). Recurring services bill per unit per year (in advance, months 0, 12…) or per month; their
 *    costs fall the same way and are Annuity. A RENTAL bills none of them — its fee is all-in.
 *  - Rollout: each wave is a share of every quantity. Hardware purchase, funder drawdown and customer
 *    capital milestones follow the wave's order month; commissioning, recurring charges and per-unit
 *    costs start at its go-live and run the full term from there. Installation fee, per-deal costs and a
 *    custom schedule's hardware payments are not phased. A line, service or the subscription can roll out differently
 *    (`rolloutTiming`): all with the first wave and/or some months ahead of the waves. Items spread
 *    over the waves in aggregate (hardware cost, capital, fees, per-unit costs) are weighted by line.
 *  - Capital schedule (SALE) splits hardware + once-off service income across months; the supplier
 *    schedule splits G Matrix's own-cash hardware outlay. Subscription (RENTAL) is a monthly fee.
 */

import { amortise, annualFromMonthly, hasSignChange, irr as periodicIrr, monthlyFromAnnualEffective, npv as npvAt } from './finance';
import type { AmortisationRow, ClassSplit, MonthRow, RolloutTiming, ScenarioInput, ScenarioResult } from './types';

export class EngineInputError extends Error {}

const pct = (v: number) => v / 100;

function validate(input: ScenarioInput): void {
  if (!Number.isInteger(input.termMonths) || input.termMonths < 1 || input.termMonths > 120) {
    throw new EngineInputError('Contract term must be a whole number of months between 1 and 120.');
  }
  for (const l of input.lines) {
    if (!Number.isFinite(l.quantity) || l.quantity < 0) throw new EngineInputError(`Quantity on "${l.description}" cannot be negative.`);
    for (const [k, v] of [['cost', l.unitCost], ['sale price', l.unitSalePrice], ['monthly fee', l.monthlyFee]] as const) {
      if (v !== undefined && (!Number.isFinite(v) || v < 0)) throw new EngineInputError(`Unit ${k} on "${l.description}" cannot be negative.`);
    }
  }
  for (const c of input.additionalCosts) {
    if (!Number.isFinite(c.amount) || c.amount < 0) throw new EngineInputError(`Additional cost "${c.label}" cannot be negative.`);
  }
  if (input.funding.type === 'FUNDER') {
    const f = input.funding;
    if (f.fundedPct < 0 || f.fundedPct > 100) throw new EngineInputError('Funded % must be between 0 and 100.');
    if (f.depositPct < 0 || f.depositPct > 100) throw new EngineInputError('Deposit % must be between 0 and 100.');
    if (f.balloonPct < 0 || f.balloonPct > 100) throw new EngineInputError('Balloon % must be between 0 and 100.');
    if (!Number.isInteger(f.termMonths) || f.termMonths < 1) throw new EngineInputError('Funding term must be at least 1 month.');
  }
  for (const sv of input.services ?? []) {
    if (!Number.isFinite(sv.quantity) || sv.quantity < 0) throw new EngineInputError(`Quantity on "${sv.description}" cannot be negative.`);
    if (!Number.isFinite(sv.unitCost) || sv.unitCost < 0 || !Number.isFinite(sv.unitPrice) || sv.unitPrice < 0) throw new EngineInputError(`Cost and price on "${sv.description}" cannot be negative.`);
  }
  for (const [label, sched] of [['Customer payment', input.capitalSchedule], ['Supplier payment', input.supplierSchedule]] as const) {
    if (!sched?.length) continue;
    for (const m of sched) {
      if (!Number.isInteger(m.month) || m.month < 0 || m.month > 120) throw new EngineInputError(`${label} months must be whole numbers from 0 to 120.`);
      if (!Number.isFinite(m.pct) || m.pct < 0) throw new EngineInputError(`${label} shares cannot be negative.`);
    }
    const total = sched.reduce((t, m) => t + m.pct, 0);
    if (Math.abs(total - 100) > 0.01) throw new EngineInputError(`${label} schedule adds up to ${Math.round(total * 100) / 100}%, not 100%.`);
  }
  if (input.rollout) {
    const r = input.rollout;
    if (!r.waves.length) throw new EngineInputError('A rollout needs at least one wave.');
    for (const w of r.waves) {
      if (!Number.isInteger(w.month) || w.month < 0 || w.month > 120) throw new EngineInputError('Rollout wave months must be whole numbers from 0 to 120.');
      if (!Number.isFinite(w.pct) || w.pct < 0) throw new EngineInputError('Rollout shares cannot be negative.');
    }
    const total = r.waves.reduce((t, w) => t + w.pct, 0);
    if (Math.abs(total - 100) > 0.01) throw new EngineInputError(`Rollout waves add up to ${Math.round(total * 100) / 100}%, not 100%.`);
    if (!Number.isInteger(r.activationLagMonths) || r.activationLagMonths < 0 || r.activationLagMonths > 24) throw new EngineInputError('Go-live lag must be 0 to 24 months.');
    for (const it of [...input.lines, ...(input.services ?? []), ...(input.subscription ? [input.subscription] : [])]) {
      const t = it.rolloutTiming;
      if (t && (!Number.isInteger(t.leadMonths) || Math.abs(t.leadMonths) > 24)) throw new EngineInputError(`Rollout shift on "${it.description}" must be a whole number of months from −24 to 24.`);
      if (t?.lagMonths !== undefined && (!Number.isInteger(t.lagMonths) || t.lagMonths < 0 || t.lagMonths > 24)) throw new EngineInputError(`Go-live lag on "${it.description}" must be 0 to 24 months.`);
    }
  }
  if (input.subscription && (!Number.isFinite(input.subscription.monthlyRate) || input.subscription.monthlyRate < 0 || input.subscription.quantity < 0)) {
    throw new EngineInputError('Subscription rate and quantity cannot be negative.');
  }
  if (input.type === 'CUSTOM') {
    const c = input.custom;
    if (!c) throw new EngineInputError('A custom scenario needs a payment schedule.');
    if (c.depositPct < 0 || c.depositPct > 100) throw new EngineInputError('Deposit % must be between 0 and 100.');
    if (!Number.isInteger(c.instalments) || c.instalments < 0) throw new EngineInputError('Instalments must be a whole number.');
    if (!Number.isInteger(c.frequencyMonths) || c.frequencyMonths < 1) throw new EngineInputError('Instalment frequency must be at least 1 month.');
    if (!Number.isInteger(c.deferredStartMonths) || c.deferredStartMonths < 0) throw new EngineInputError('Deferred start cannot be negative.');
  }
}

/** Sum several amortisation schedules month by month (one per rollout wave). */
function mergeSchedules(schedules: AmortisationRow[][]): AmortisationRow[] {
  if (schedules.length === 1) return schedules[0]!;
  const byMonth = new Map<number, AmortisationRow>();
  for (const sch of schedules)
    for (const r of sch) {
      const m = byMonth.get(r.month);
      if (!m) byMonth.set(r.month, { ...r });
      else for (const k of ['opening', 'payment', 'interest', 'principal', 'balloon', 'closing'] as const) m[k] += r[k];
    }
  return [...byMonth.values()].sort((a, b) => a.month - b.month);
}

interface Wave {
  share: number;
  start: number;
  live: number;
}

/**
 * Blend items' wave lists into one, weighting each by its value (e.g. hardware cost): the result's
 * shares add up to 1. Falls back to `fallback` when every weight is zero.
 */
function blend(items: { weight: number; waves: Wave[] }[], fallback: Wave[]): Wave[] {
  const total = items.reduce((t, i) => t + i.weight, 0);
  if (total <= 0) return fallback;
  const byKey = new Map<string, Wave>();
  for (const it of items) {
    if (it.weight <= 0) continue;
    for (const w of it.waves) {
      const k = `${w.start}:${w.live}`;
      const share = (w.share * it.weight) / total;
      const hit = byKey.get(k);
      if (hit) hit.share += share;
      else byKey.set(k, { share, start: w.start, live: w.live });
    }
  }
  return [...byKey.values()].sort((a, b) => a.start - b.start || a.live - b.live);
}

const split = (hardware: number, annuity: number): ClassSplit => ({ hardware, annuity, total: hardware + annuity });
const ratio = (n: number, d: number) => (Math.abs(d) < 1e-9 ? null : n / d);

export function runScenario(input: ScenarioInput): ScenarioResult {
  validate(input);
  const warnings: string[] = [];
  const n = input.termMonths;
  const timing = input.billingTiming ?? 'ARREARS';
  const deferral = input.type === 'CUSTOM' ? input.custom!.deferredStartMonths : 0;
  const lines = input.lines.filter((l) => l.quantity > 0);
  const units = lines.reduce((s, l) => s + l.quantity, 0);
  if (units === 0) warnings.push('No units on this scenario — add a quantity to see results.');

  const hardwareCost = lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);
  const services = (input.services ?? []).filter((sv) => sv.quantity > 0);
  const billsServices = input.type !== 'RENTAL';
  const onceOffServices = services.filter((sv) => sv.kind === 'ONCE_OFF');
  const recurringServices = services.filter((sv) => sv.kind === 'RECURRING');
  const onceOffServicePrice = billsServices ? onceOffServices.reduce((s, sv) => s + sv.quantity * sv.unitPrice, 0) : 0;
  const onceOffServiceCost = onceOffServices.reduce((s, sv) => s + sv.quantity * sv.unitCost, 0);
  // Customer-billed capital: hardware price plus once-off services (instalment-able on CUSTOM).
  const hardwarePrice = lines.reduce((s, l) => s + l.quantity * (l.unitSalePrice ?? 0), 0) + onceOffServicePrice;
  const subscriptionMonthly = input.type === 'RENTAL' && input.subscription ? input.subscription.quantity * input.subscription.monthlyRate : 0;
  if (input.subscription && input.type !== 'RENTAL' && input.subscription.monthlyRate > 0) warnings.push('The subscription fee only applies to rental scenarios; it is ignored here.');
  const baseMonthlyFees = lines.reduce((s, l) => s + l.quantity * (l.monthlyFee ?? 0), 0) + subscriptionMonthly;
  const deviceClass = input.type === 'RENTAL' ? 'annuity' : 'hardware';
  // Deployment waves: share of quantities, order month, go-live month. One wave at 0 when not phased.
  const waves = input.rollout
    ? input.rollout.waves.filter((w) => w.pct > 0).map((w) => ({ share: w.pct / 100, start: w.month, live: w.month + input.rollout!.activationLagMonths }))
    : [{ share: 1, start: 0, live: 0 }];
  // Per-line timing: all with the first wave and/or shifted earlier (never before month 0).
  let clamped = false;
  const wavesFor = (t: RolloutTiming | undefined): Wave[] => {
    if (!input.rollout || !t || (t.mode === 'WAVES' && t.leadMonths === 0 && t.lagMonths === undefined)) return waves;
    const first = waves.reduce((a, w) => (w.start < a.start ? w : a), waves[0]!);
    const base = t.mode === 'FIRST' ? [{ share: 1, start: first.start, live: first.live }] : waves;
    return base.map((w) => {
      const start = w.start - t.leadMonths;
      if (start < 0) clamped = true;
      const s = Math.max(0, start);
      return { share: w.share, start: s, live: s + (t.lagMonths ?? w.live - w.start) };
    });
  };
  const lineWaves = lines.map((l) => wavesFor(l.rolloutTiming));
  const hwWaves = blend(lines.map((l, i) => ({ weight: l.quantity * l.unitCost, waves: lineWaves[i]! })), waves);
  const unitWaves = blend(lines.map((l, i) => ({ weight: l.quantity, waves: lineWaves[i]! })), waves);
  const serviceWaves = new Map(services.map((sv) => [sv, wavesFor(sv.rolloutTiming)]));
  const capitalWaves = blend(
    [
      ...lines.map((l, i) => ({ weight: l.quantity * (l.unitSalePrice ?? 0), waves: lineWaves[i]! })),
      ...(billsServices ? onceOffServices.map((sv) => ({ weight: sv.quantity * sv.unitPrice, waves: serviceWaves.get(sv)! })) : []),
    ],
    waves,
  );
  const subscriptionWaves = wavesFor(input.subscription?.rolloutTiming);
  const feeWaves = blend([...lines.map((l, i) => ({ weight: l.quantity * (l.monthlyFee ?? 0), waves: lineWaves[i]! })), { weight: subscriptionMonthly, waves: subscriptionWaves }], waves);
  const onceOffCostWaves = blend(onceOffServices.map((sv) => ({ weight: sv.quantity * sv.unitCost, waves: serviceWaves.get(sv)! })), waves);
  const allWaves = [waves, hwWaves, unitWaves, capitalWaves, feeWaves, onceOffCostWaves, ...serviceWaves.values()].flat();
  const lastLive = Math.max(...allWaves.map((w) => w.live));
  const lastStart = Math.max(...allWaves.map((w) => w.start));
  if (clamped) warnings.push('Some lines are set to roll out before month 0; they are ordered at month 0 instead.');

  // ── Funder schedule (cash timing of the hardware) ──
  let funderSchedule: AmortisationRow[] | null = null;
  let upfrontHardwareOutflow = hardwareCost;
  let fundingCost = 0;
  if (input.funding.type === 'FUNDER' && hardwareCost > 0) {
    const f = input.funding;
    const funded = hardwareCost * pct(f.fundedPct);
    const deposit = funded * pct(f.depositPct);
    const principal = funded - deposit;
    const balloon = principal * pct(f.balloonPct);
    funderSchedule = mergeSchedules(hwWaves.map((w) => amortise(principal * w.share, pct(f.annualRatePct) / 12, f.termMonths, balloon * w.share, w.start + 1, 1)));
    upfrontHardwareOutflow = hardwareCost - funded + deposit;
    const repaid = funderSchedule.reduce((s, r) => s + r.payment + r.balloon, 0);
    fundingCost = repaid - principal + f.upfrontFee;
    if (f.termMonths > n) warnings.push(`Funder repayments run ${f.termMonths - n} months beyond the contract term.`);
  }

  // ── Customer instalment schedule (CUSTOM) ──
  let instalmentSchedule: AmortisationRow[] = [];
  let depositIn = 0;
  let balanceDueAtStart = 0;
  if (input.type === 'CUSTOM') {
    const c = input.custom!;
    depositIn = hardwarePrice * pct(c.depositPct);
    const balance = hardwarePrice - depositIn;
    if (balance > 0) {
      if (c.instalments === 0) {
        balanceDueAtStart = balance;
      } else {
        const ratePerPeriod = (pct(c.annualRatePct) * c.frequencyMonths) / 12;
        instalmentSchedule = amortise(balance, ratePerPeriod, c.instalments, 0, deferral + c.frequencyMonths, c.frequencyMonths);
      }
    }
  }

  const lastInstalmentMonth = instalmentSchedule.at(-1)?.month ?? 0;
  const lastFundingMonth = funderSchedule?.at(-1)?.month ?? 0;
  const lastScheduleMonth = Math.max(0, ...(input.type === 'SALE' ? (input.capitalSchedule ?? []) : []).map((m) => m.month), ...(input.supplierSchedule ?? []).map((m) => m.month));
  const horizon = Math.max(lastLive + n + deferral, lastInstalmentMonth, lastFundingMonth, lastStart + lastScheduleMonth);

  const rows: MonthRow[] = Array.from({ length: horizon + 1 }, (_, month) => ({
    month,
    inflowHardware: 0,
    inflowAnnuity: 0,
    inflow: 0,
    outflowHardwarePurchase: 0,
    outflowAdditional: 0,
    outflowServices: 0,
    outflowFunding: 0,
    outflow: 0,
    net: 0,
    cumulative: 0,
    annuityContribution: 0,
  }));
  const at = (m: number) => rows[m]!;

  // ── Revenue ──
  let revHardware = 0;
  let revAnnuity = 0;
  let instalmentInterest = 0;

  if (input.installationFee > 0) {
    at(0).inflowHardware += input.installationFee;
    revHardware += input.installationFee;
  }

  if (input.type === 'SALE' && hardwarePrice > 0) {
    const schedule = input.capitalSchedule?.length ? input.capitalSchedule : [{ month: Math.floor(input.salePaymentMonth ?? 0), pct: 100 }];
    for (const w of capitalWaves) for (const ms of schedule) at(Math.min(Math.max(0, w.start + ms.month), horizon)).inflowHardware += (hardwarePrice * w.share * ms.pct) / 100;
    revHardware += hardwarePrice;
  }

  if (input.type === 'CUSTOM') {
    if (depositIn > 0) at(0).inflowHardware += depositIn;
    if (balanceDueAtStart > 0) at(deferral).inflowHardware += balanceDueAtStart;
    for (const r of instalmentSchedule) {
      at(r.month).inflowHardware += r.payment;
      instalmentInterest += r.interest;
    }
    revHardware += hardwarePrice + instalmentInterest;
  }

  // Monthly fees (annuity), escalating each 12 billed months.
  if (baseMonthlyFees > 0) {
    for (const w of feeWaves) {
      for (let k = 1; k <= n; k++) {
        const month = w.live + deferral + (timing === 'ARREARS' ? k : k - 1);
        const fee = w.share * baseMonthlyFees * Math.pow(1 + pct(input.escalationPct), Math.floor((k - 1) / 12));
        at(month).inflowAnnuity += fee;
        at(month).annuityContribution += fee;
        revAnnuity += fee;
      }
    }
  }

  // Platform access fee (SALE): yearly in advance, per unit.
  if (input.type === 'SALE' && input.platformFeeAnnual > 0 && units > 0) {
    for (const w of unitWaves) {
      for (let m = 0; m < n; m += 12) {
        const years = Math.min(12, n - m) / 12; // pro-rata a final part-year
        const fee = input.platformFeeAnnual * units * years * w.share;
        at(w.live + m).inflowAnnuity += fee;
        revAnnuity += fee;
        // Spread across the months it covers for the coverage contribution series.
        const months = Math.min(12, n - m);
        for (let j = 1; j <= months; j++) at(w.live + m + j).annuityContribution += fee / months;
      }
    }
  }

  // Recurring services. Prices bill on SALE / CUSTOM (shifted by any deferral); costs always count.
  const priceEsc = (years: number) => Math.pow(1 + pct(input.escalationPct), years);
  const costEsc = (years: number) => Math.pow(1 + pct(input.costEscalationPct ?? 0), years);
  let serviceCost = 0;
  const postServiceCost = (month: number, amt: number) => {
    at(month).outflowServices += amt;
    serviceCost += amt;
  };
  for (const sv of recurringServices) {
    for (const w of serviceWaves.get(sv)!) {
      const price = billsServices ? sv.quantity * sv.unitPrice * w.share : 0;
      const cost = sv.quantity * sv.unitCost * w.share;
      const off = w.live + deferral;
      if ((sv.period ?? 'YEAR') === 'YEAR') {
        for (let m = 0; m < n; m += 12) {
          const months = Math.min(12, n - m);
          const share = months / 12; // pro-rata a final part-year
          const p = price * share * priceEsc(m / 12);
          const c = cost * share * costEsc(m / 12);
          if (p > 0) {
            at(off + m).inflowAnnuity += p;
            revAnnuity += p;
          }
          if (c > 0) postServiceCost(off + m, c);
          for (let j = 1; j <= months; j++) at(off + m + j).annuityContribution += (p - c) / months;
        }
      } else {
        for (let k = 1; k <= n; k++) {
          const y = Math.floor((k - 1) / 12);
          if (price > 0) {
            const month = off + (timing === 'ARREARS' ? k : k - 1);
            const p = price * priceEsc(y);
            at(month).inflowAnnuity += p;
            at(month).annuityContribution += p;
            revAnnuity += p;
          }
          if (cost > 0) {
            const c = cost * costEsc(y);
            postServiceCost(off + k, c);
            at(off + k).annuityContribution -= c;
          }
        }
      }
    }
  }
  const recurringServiceCost = serviceCost;
  if (onceOffServiceCost > 0) for (const w of onceOffCostWaves) postServiceCost(w.live, onceOffServiceCost * w.share);

  // ── Costs ──
  const supplier = input.supplierSchedule?.length ? input.supplierSchedule : [{ month: 0, pct: 100 }];
  if (upfrontHardwareOutflow > 0) for (const w of hwWaves) for (const ms of supplier) at(Math.min(w.start + ms.month, horizon)).outflowHardwarePurchase += (upfrontHardwareOutflow * w.share * ms.pct) / 100;
  if (funderSchedule && input.funding.type === 'FUNDER') {
    at(0).outflowFunding += input.funding.upfrontFee;
    for (const r of funderSchedule) {
      const due = r.payment + r.balloon;
      at(r.month).outflowFunding += due;
      if (input.type === 'RENTAL') at(r.month).annuityContribution -= due;
    }
  }

  let additionalHardware = 0;
  let additionalAnnuity = 0;
  for (const c of input.additionalCosts) {
    const post = (month: number, amt: number) => {
      at(month).outflowAdditional += amt;
      if (c.classification === 'HARDWARE') additionalHardware += amt;
      else additionalAnnuity += amt;
    };
    // Per-unit costs follow the rollout; per-deal costs start at month 0.
    for (const w of c.basis === 'PER_UNIT' ? unitWaves : [{ share: 1, start: 0, live: 0 }]) {
      const per = (c.basis === 'PER_UNIT' ? c.amount * units : c.amount) * w.share;
      if (per === 0) continue;
      if (c.frequency === 'ONCE_OFF') post(w.live, per);
      else if (c.frequency === 'MONTHLY') {
        for (let m = 1; m <= n; m++) {
          post(w.live + deferral + m, per);
          at(w.live + deferral + m).annuityContribution -= per;
        }
      } else {
        for (let m = 0; m < n; m += 12) post(w.live + m, per);
      }
    }
  }

  // ── Totals ──
  let cumulative = 0;
  let minCum = 0;
  let minMonth: number | null = null;
  for (const r of rows) {
    r.inflow = r.inflowHardware + r.inflowAnnuity;
    r.outflow = r.outflowHardwarePurchase + r.outflowAdditional + r.outflowServices + r.outflowFunding;
    r.net = r.inflow - r.outflow;
    cumulative += r.net;
    r.cumulative = cumulative;
    if (cumulative < minCum - 1e-9) {
      minCum = cumulative;
      minMonth = r.month;
    }
  }

  let paybackMonth: number | null = null;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i]!.cumulative < -1e-9) {
      paybackMonth = i === rows.length - 1 ? null : i + 1;
      break;
    }
    if (i === 0) paybackMonth = 0;
  }

  const flows = rows.map((r) => r.net);
  // IRR only means something when G Matrix actually puts cash in. A deal whose cumulative cash never
  // dips below zero (e.g. a sale paid upfront) has no investment to earn a return on: its "IRR" would
  // be a misleading negative number from later small outflows.
  let irr: number | null = null;
  let irrStatus: ScenarioResult['irrStatus'];
  if (!hasSignChange(flows)) irrStatus = 'NO_SIGN_CHANGE';
  else if (minCum > -1) irrStatus = 'NO_INVESTMENT';
  else {
    const monthlyIrr = periodicIrr(flows);
    irr = monthlyIrr === null ? null : annualFromMonthly(monthlyIrr);
    irrStatus = monthlyIrr === null ? 'NOT_FOUND' : 'OK';
  }
  const npv = npvAt(monthlyFromAnnualEffective(pct(input.discountRatePct)), flows);

  const deviceCostHw = deviceClass === 'hardware' ? hardwareCost + fundingCost : 0;
  const deviceCostAn = deviceClass === 'annuity' ? hardwareCost + fundingCost : 0;
  const onceOffHw = deviceClass === 'hardware' ? onceOffServiceCost : 0;
  const onceOffAn = deviceClass === 'annuity' ? onceOffServiceCost : 0;
  const costByClass = split(deviceCostHw + additionalHardware + onceOffHw, deviceCostAn + additionalAnnuity + onceOffAn + recurringServiceCost);
  const revenue = split(revHardware, revAnnuity);
  const gp = split(revenue.hardware - costByClass.hardware, revenue.annuity - costByClass.annuity);

  const platformMonthly = input.type === 'SALE' ? (input.platformFeeAnnual * units) / 12 : 0;
  const recurringServiceMonthly = billsServices
    ? recurringServices.reduce((s, sv) => s + (sv.quantity * sv.unitPrice) / ((sv.period ?? 'YEAR') === 'YEAR' ? 12 : 1), 0)
    : 0;
  const mrr = baseMonthlyFees + platformMonthly + recurringServiceMonthly;

  if (gp.total < 0) warnings.push('This scenario loses money over the term.');
  if (input.type === 'RENTAL' && baseMonthlyFees === 0 && units > 0) warnings.push('Rental scenario has no monthly fee.');

  const totalsInflow = rows.reduce((s, r) => s + r.inflow, 0);
  const totalsOutflow = rows.reduce((s, r) => s + r.outflow, 0);

  return {
    type: input.type,
    termMonths: n,
    horizonMonths: horizon,
    units,
    revenue,
    costs: {
      hardware: hardwareCost,
      additional: additionalHardware + additionalAnnuity,
      services: serviceCost,
      funding: fundingCost,
      total: hardwareCost + additionalHardware + additionalAnnuity + serviceCost + fundingCost,
      byClass: costByClass,
    },
    grossProfit: gp,
    grossMargin: {
      hardware: ratio(gp.hardware, revenue.hardware),
      annuity: ratio(gp.annuity, revenue.annuity),
      total: ratio(gp.total, revenue.total),
    },
    mrr,
    arr: mrr * 12,
    tcv: revenue.total,
    npv,
    irr,
    irrStatus,
    paybackMonth,
    peakCashRequirement: minCum < 0 ? -minCum : 0,
    peakCashMonth: minMonth,
    totals: { inflow: totalsInflow, outflow: totalsOutflow, net: totalsInflow - totalsOutflow },
    months: rows,
    funderSchedule,
    customerPayments: rows.map((r) => r.inflow),
    warnings,
  };
}
