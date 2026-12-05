/** Financial primitives. Pure, unrounded. */

import type { AmortisationRow } from './types';

/** Effective monthly rate equivalent to an effective annual rate (fractions). */
export function monthlyFromAnnualEffective(annual: number): number {
  return Math.pow(1 + annual, 1 / 12) - 1;
}

/** Annualise a monthly rate (fractions). */
export function annualFromMonthly(monthly: number): number {
  return Math.pow(1 + monthly, 12) - 1;
}

/** NPV of cash flows indexed by period (index 0 undiscounted). */
export function npv(rate: number, flows: readonly number[]): number {
  let total = 0;
  for (let t = 0; t < flows.length; t++) total += (flows[t] ?? 0) / Math.pow(1 + rate, t);
  return total;
}

export function hasSignChange(flows: readonly number[]): boolean {
  let pos = false;
  let neg = false;
  for (const f of flows) {
    if (f > 1e-9) pos = true;
    else if (f < -1e-9) neg = true;
    if (pos && neg) return true;
  }
  return false;
}

/**
 * Periodic IRR by bracketed bisection. Returns null when there is no sign change or no root
 * can be bracketed. Where several roots exist, returns the one nearest above -99.99%
 * found while scanning upward (the conventional "first" IRR).
 */
export function irr(flows: readonly number[]): number | null {
  if (!hasSignChange(flows)) return null;
  const f = (r: number) => npv(r, flows);
  // Scan a grid of rates for every sign change and bisect each one. Flows that change sign more than
  // once (e.g. yearly costs against monthly income) can have several roots; the one nearest zero is
  // the meaningful return — the others sit near −100% or at absurd rates.
  const grid: number[] = [-0.9999];
  for (let r = -0.99; r < 0; r += 0.01) grid.push(r);
  for (let r = 0; r <= 1; r += 0.0025) grid.push(r);
  for (let r = 1.05; r <= 10; r += 0.05) grid.push(r);
  const bisect = (a: number, b: number, fa: number) => {
    for (let k = 0; k < 200; k++) {
      const m = (a + b) / 2;
      const fm = f(m);
      if (Math.abs(fm) < 1e-9 || (b - a) / 2 < 1e-12) return m;
      if (Math.sign(fm) === Math.sign(fa)) {
        a = m;
        fa = fm;
      } else {
        b = m;
      }
    }
    return (a + b) / 2;
  };
  let best: number | null = null;
  const consider = (r: number) => {
    if (best === null || Math.abs(r) < Math.abs(best)) best = r;
  };
  let lo = grid[0]!;
  let flo = f(lo);
  for (let i = 1; i < grid.length; i++) {
    const hi = grid[i]!;
    const fhi = f(hi);
    if (Number.isFinite(flo)) {
      if (flo === 0) consider(lo);
      else if (Number.isFinite(fhi) && fhi !== 0 && Math.sign(flo) !== Math.sign(fhi)) consider(bisect(lo, hi, flo));
    }
    lo = hi;
    flo = fhi;
  }
  if (Number.isFinite(flo) && flo === 0) consider(lo);
  return best;
}

/**
 * Level payment (in arrears) that amortises `principal` over `n` periods at `rate` per period,
 * leaving `balloon` outstanding to be paid with the last payment.
 */
export function levelPayment(principal: number, rate: number, n: number, balloon = 0): number {
  if (n <= 0) return 0;
  if (rate === 0) return (principal - balloon) / n;
  const disc = Math.pow(1 + rate, -n);
  return ((principal - balloon * disc) * rate) / (1 - disc);
}

/**
 * Amortisation schedule. Payment k (1…n) falls at month `firstMonth + (k-1) * spacing`.
 * The balloon is paid together with the final payment.
 */
export function amortise(
  principal: number,
  ratePerPeriod: number,
  n: number,
  balloon: number,
  firstMonth = 1,
  spacing = 1,
): AmortisationRow[] {
  const rows: AmortisationRow[] = [];
  if (n <= 0 || principal <= 0) return rows;
  const pmt = levelPayment(principal, ratePerPeriod, n, balloon);
  let bal = principal;
  for (let k = 1; k <= n; k++) {
    const interest = bal * ratePerPeriod;
    const principalPart = pmt - interest;
    const isLast = k === n;
    const closing = bal - principalPart - (isLast ? balloon : 0);
    rows.push({
      month: firstMonth + (k - 1) * spacing,
      opening: bal,
      payment: pmt,
      interest,
      principal: principalPart,
      balloon: isLast ? balloon : 0,
      closing,
    });
    bal = closing;
  }
  return rows;
}
