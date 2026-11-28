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
 */

import { amortise, annualFromMonthly, hasSignChange, irr as periodicIrr, monthlyFromAnnualEffective, npv as npvAt } from './finance';
import type { AmortisationRow, ClassSplit, MonthRow, ScenarioInput, ScenarioResult } from './types';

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
  if (input.type === 'CUSTOM') {
    const c = input.custom;
    if (!c) throw new EngineInputError('A custom scenario needs a payment schedule.');
    if (c.depositPct < 0 || c.depositPct > 100) throw new EngineInputError('Deposit % must be between 0 and 100.');
    if (!Number.isInteger(c.instalments) || c.instalments < 0) throw new EngineInputError('Instalments must be a whole number.');
    if (!Number.isInteger(c.frequencyMonths) || c.frequencyMonths < 1) throw new EngineInputError('Instalment frequency must be at least 1 month.');
    if (!Number.isInteger(c.deferredStartMonths) || c.deferredStartMonths < 0) throw new EngineInputError('Deferred start cannot be negative.');
  }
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
  const hardwarePrice = lines.reduce((s, l) => s + l.quantity * (l.unitSalePrice ?? 0), 0);
  const baseMonthlyFees = lines.reduce((s, l) => s + l.quantity * (l.monthlyFee ?? 0), 0);
  const deviceClass = input.type === 'RENTAL' ? 'annuity' : 'hardware';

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
    funderSchedule = amortise(principal, pct(f.annualRatePct) / 12, f.termMonths, balloon, 1, 1);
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
  const horizon = Math.max(n + deferral, lastInstalmentMonth, lastFundingMonth);

  const rows: MonthRow[] = Array.from({ length: horizon + 1 }, (_, month) => ({
    month,
    inflowHardware: 0,
    inflowAnnuity: 0,
    inflow: 0,
    outflowHardwarePurchase: 0,
    outflowAdditional: 0,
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
    const m = Math.min(Math.max(0, Math.floor(input.salePaymentMonth ?? 0)), horizon);
    at(m).inflowHardware += hardwarePrice;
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
    for (let k = 1; k <= n; k++) {
      const month = deferral + (timing === 'ARREARS' ? k : k - 1);
      const fee = baseMonthlyFees * Math.pow(1 + pct(input.escalationPct), Math.floor((k - 1) / 12));
      at(month).inflowAnnuity += fee;
      at(month).annuityContribution += fee;
      revAnnuity += fee;
    }
  }

  // Platform access fee (SALE): yearly in advance, per unit.
  if (input.type === 'SALE' && input.platformFeeAnnual > 0 && units > 0) {
    for (let m = 0; m < n; m += 12) {
      const years = Math.min(12, n - m) / 12; // pro-rata a final part-year
      const fee = input.platformFeeAnnual * units * years;
      at(m).inflowAnnuity += fee;
      revAnnuity += fee;
      // Spread across the months it covers for the coverage contribution series.
      const months = Math.min(12, n - m);
      for (let j = 1; j <= months; j++) at(m + j).annuityContribution += fee / months;
    }
  }

  // ── Costs ──
  at(0).outflowHardwarePurchase += upfrontHardwareOutflow;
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
    const per = c.basis === 'PER_UNIT' ? c.amount * units : c.amount;
    if (per === 0) continue;
    const post = (month: number, amt: number) => {
      at(month).outflowAdditional += amt;
      if (c.classification === 'HARDWARE') additionalHardware += amt;
      else additionalAnnuity += amt;
    };
    if (c.frequency === 'ONCE_OFF') post(0, per);
    else if (c.frequency === 'MONTHLY') {
      for (let m = 1; m <= n; m++) {
        post(deferral + m, per);
        at(deferral + m).annuityContribution -= per;
      }
    } else {
      for (let m = 0; m < n; m += 12) post(m, per);
    }
  }

  // ── Totals ──
  let cumulative = 0;
  let minCum = 0;
  let minMonth: number | null = null;
  for (const r of rows) {
    r.inflow = r.inflowHardware + r.inflowAnnuity;
    r.outflow = r.outflowHardwarePurchase + r.outflowAdditional + r.outflowFunding;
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
  const costByClass = split(deviceCostHw + additionalHardware, deviceCostAn + additionalAnnuity);
  const revenue = split(revHardware, revAnnuity);
  const gp = split(revenue.hardware - costByClass.hardware, revenue.annuity - costByClass.annuity);

  const platformMonthly = input.type === 'SALE' ? (input.platformFeeAnnual * units) / 12 : 0;
  const mrr = baseMonthlyFees + platformMonthly;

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
      funding: fundingCost,
      total: hardwareCost + additionalHardware + additionalAnnuity + fundingCost,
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
