/** Customer-facing calculations (§7): ROI on the service and total cost of ownership. */

import type { ScenarioResult } from './types';

export interface TheftCostLine {
  label: string;
  annualAmount: number;
}

export interface CustomerRoiInput {
  theftCosts: TheftCostLine[];
  /** Assumed reduction in theft losses, % (0–100). */
  reductionPct: number;
  /** What the customer pays G Matrix each month (index 0 = upfront), excl. VAT. */
  customerPayments: readonly number[];
  termMonths: number;
}

export interface CustomerRoiResult {
  annualTheftCost: number;
  annualSaving: number;
  totalSaving: number;
  totalServiceCost: number;
  /** Average annual cost of the service over the term. */
  annualServiceCost: number;
  netBenefit: number;
  /** (saving − cost) / cost as a fraction. null when the service costs nothing. */
  roi: number | null;
  /** First month the customer's cumulative saving covers their cumulative payments. null = not within term. */
  paybackMonth: number | null;
}

export function customerRoi(input: CustomerRoiInput): CustomerRoiResult {
  const annualTheftCost = input.theftCosts.reduce((s, l) => s + Math.max(0, l.annualAmount), 0);
  const reduction = Math.min(100, Math.max(0, input.reductionPct)) / 100;
  const annualSaving = annualTheftCost * reduction;
  const monthlySaving = annualSaving / 12;
  const n = input.termMonths;
  const totalSaving = monthlySaving * n;
  const totalServiceCost = input.customerPayments.reduce((s, p) => s + p, 0);

  let paybackMonth: number | null = null;
  let cumSaving = 0;
  let cumCost = 0;
  const horizon = Math.max(n, input.customerPayments.length - 1);
  for (let m = 0; m <= horizon; m++) {
    cumCost += input.customerPayments[m] ?? 0;
    if (m >= 1 && m <= n) cumSaving += monthlySaving;
    if (cumSaving >= cumCost - 1e-9 && cumCost > 0 && m >= 1) {
      paybackMonth = m;
      break;
    }
  }

  return {
    annualTheftCost,
    annualSaving,
    totalSaving,
    totalServiceCost,
    annualServiceCost: n > 0 ? (totalServiceCost / n) * 12 : 0,
    netBenefit: totalSaving - totalServiceCost,
    roi: totalServiceCost > 0 ? (totalSaving - totalServiceCost) / totalServiceCost : null,
    paybackMonth,
  };
}

export interface TcoComparison {
  termMonths: number;
  buy: { upfront: number; recurring: number; total: number };
  service: { upfront: number; recurring: number; total: number };
  /** Positive = the service costs the customer less than buying over the same term. */
  serviceSaving: number;
}

/** Compare what the customer pays to buy vs to rent, over the same term. */
export function totalCostOfOwnership(buy: ScenarioResult, service: ScenarioResult): TcoComparison {
  const sum = (r: ScenarioResult) => {
    const upfront = r.customerPayments[0] ?? 0;
    const total = r.customerPayments.reduce((s, p) => s + p, 0);
    return { upfront, recurring: total - upfront, total };
  };
  const b = sum(buy);
  const s = sum(service);
  return { termMonths: Math.max(buy.termMonths, service.termMonths), buy: b, service: s, serviceSaving: b.total - s.total };
}

/** VAT helper for customer-facing outputs; the engine itself is VAT-exclusive. */
export function withVat(amountExcl: number, vatRatePct: number) {
  const vat = amountExcl * (vatRatePct / 100);
  return { excl: amountExcl, vat, incl: amountExcl + vat };
}
