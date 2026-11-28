import { checkApproval, type ApprovalRules, type ScenarioResult } from '@/lib/engine';

const r0 = (n: number) => Math.round(n);
const pct = (n: number | null) => (n === null ? null : Math.round(n * 1000) / 10);

/**
 * What the advisor sees of a result. The model never does its own maths (brief §11.1): it quotes
 * these numbers. In Customer mode internal figures — cost, margin, profit, funding, NPV, IRR,
 * peak cash — are removed before they reach the model (brief §11.3).
 */
export function summariseResult(r: ScenarioResult, opts: { rules?: ApprovalRules; customerMode?: boolean } = {}) {
  const customer = {
    structure: r.type,
    termMonths: r.termMonths,
    units: r.units,
    hardwarePrice: r0(r.revenue.hardware),
    monthlyRecurring: r0(r.mrr),
    contractValue: r0(r.tcv),
    customerPaysUpfront: r0(r.customerPayments[0] ?? 0),
  };
  if (opts.customerMode) return { ...customer, note: 'Customer mode: internal figures (cost, margin, profit, funding, returns) are hidden.' };
  const approval = opts.rules ? checkApproval(r, opts.rules) : null;
  return {
    ...customer,
    revenue: { hardware: r0(r.revenue.hardware), annuity: r0(r.revenue.annuity), total: r0(r.revenue.total) },
    grossProfit: { hardware: r0(r.grossProfit.hardware), annuity: r0(r.grossProfit.annuity), total: r0(r.grossProfit.total) },
    grossMarginPct: { hardware: pct(r.grossMargin.hardware), annuity: pct(r.grossMargin.annuity), total: pct(r.grossMargin.total) },
    npv: r0(r.npv),
    irrPct: r.irr === null ? null : pct(r.irr),
    irrNote: r.irrStatus === 'OK' ? undefined : r.irrStatus === 'NO_INVESTMENT' ? 'n/a — cumulative cash never goes negative, so there is no investment to earn a return on' : 'n/a — no sign change in cash flows',
    paybackMonth: r.paybackMonth,
    peakCashNeed: r0(r.peakCashRequirement),
    peakCashMonth: r.peakCashMonth,
    approval: approval ? { needsManagementApproval: approval.required, reasons: approval.reasons.map((x) => x.message) } : undefined,
    warnings: r.warnings.length ? r.warnings : undefined,
  };
}
