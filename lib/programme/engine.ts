/**
 * runProgramme — month-by-month cash flow, stream economics and headline metrics for a programme.
 * Pure: no UI, no database. Amounts in rand excluding VAT; nothing is rounded here.
 *
 * Conventions (docs/programme-model.md):
 *  - Month 1 is the first month. Arrays are indexed month − 1.
 *  - Deployment: each rollout phase spreads its units evenly from its start to its end month.
 *  - Unit sale: price at each unit's deployment month plus the customer terms' offsets; cost at the
 *    supplier terms' offsets. Offsets before month 1 fall in month 1.
 *  - Unit rental: unit cost paid in the deployment month; rent monthly in advance from that month for
 *    the term; bad debt is a share of rent, warranty a % of unit cost a year, both spread with the rent.
 *  - Unit recurring: MONTH bills monthly from deployment; YEAR bills yearly in advance (a final part
 *    year pro rata). Cost falls the same way. Renewal % thins the base each year after the first.
 *  - Escalation steps on each anniversary of a unit's (or fee's) own start.
 *  - Funding cost: the funding rate ÷ 12 on the funded balance's negative opening balance each month,
 *    compounding. RENTAL_BOOK funds the rental streams on their own; PROGRAMME the whole programme.
 *  - A project fee credited against other streams reduces their cash in until it is used up; the
 *    credit shows against the project, so its net revenue falls by the amount credited.
 *  - Risk weighting multiplies each month's net cash by the probability of passing every gate on or
 *    before that month.
 */

import { annualFromMonthly, hasSignChange, irr as periodicIrr, monthlyFromAnnualEffective, npv as npvAt } from '@/lib/engine/finance';
import type { ProgrammeInput, Quantity, Status, Stream, StreamGroup } from './schema';

export interface StreamResult {
  key: string;
  label: string;
  group: StreamGroup;
  type: Stream['type'];
  enabled: boolean;
  billing: 'BILLED' | 'BUNDLED';
  units: number;
  /** Resolved per-unit cost and price (rent or fee for rentals and fixed fees). */
  unitCost: number;
  unitPrice: number;
  costStatus: Status;
  priceStatus: Status;
  revenue: number;
  cost: number;
  /** Bad debt and warranty (rental streams), included in cost. */
  allowances: number;
  gp: number;
  gm: number | null;
  revenueWindow: number;
  gpWindow: number;
  inflow: number[];
  outflow: number[];
}

export interface ProgrammeMetrics {
  peakFunding: number;
  peakMonth: number | null;
  lowestBalance: number;
  /** First month from which cumulative cash stays ≥ 0. 1 if it never goes negative; null if it never recovers. */
  breakevenMonth: number | null;
  npv: number;
  irr: number | null;
  /** Product of all gate probabilities (1 without gates). */
  probability: number;
  riskNpv: number;
  riskCashProfit: number;
  /** Recurring and fixed fees as a share of revenue over the horizon. */
  recurringShare: number | null;
  /** Highest monthly recurring revenue (unit recurring + fixed fees + rent). */
  peakMrr: number;
  units: number;
  /** Shares of direct cost, and of revenue, by status. */
  confidence: { cost: Record<Status, number>; revenue: Record<Status, number> };
}

export interface BookMetrics {
  hardwareFunded: number;
  peakFunding: number;
  peakMonth: number | null;
  breakevenMonth: number | null;
  revenue: number;
  allowances: number;
  fundingCost: number;
  profitWindow: number;
  profitLife: number;
  npv: number;
  irr: number | null;
  cumulative: number[];
}

export interface UnitEconomics {
  unitLabel: string;
  buy: { price: number; cost: number; gp: number; margin: number | null } | null;
  rent: { monthly: number; term: number; revenue: number; cost: number; allowances: number; gp: number; recoveryMonths: number | null; cashMultiple: number | null } | null;
  recurringGpPerUnit: number;
  recurringMonthlyPerUnit: number;
}

export interface ProgrammeResult {
  horizon: number;
  windowMonths: number;
  months: number[];
  inflow: number[];
  outflow: number[];
  fundingCost: number[];
  net: number[];
  cumulative: number[];
  riskCumulative: number[] | null;
  probabilityByMonth: number[];
  deployed: number[];
  installed: number[];
  inflowByGroup: Record<StreamGroup, number[]>;
  streams: StreamResult[];
  totals: { revenue: number; cost: number; allowances: number; gp: number; gm: number | null; fundingCost: number; cashProfit: number; revenueWindow: number; cashProfitWindow: number };
  metrics: ProgrammeMetrics;
  book: BookMetrics | null;
  unitEconomics: UnitEconomics | null;
  warnings: string[];
}

const pct = (v: number) => v / 100;
const ratio = (n: number, d: number) => (Math.abs(d) < 1e-9 ? null : n / d);
const zeros = (n: number) => Array.from({ length: n }, () => 0);
const sum = (a: readonly number[]) => a.reduce((s, x) => s + x, 0);

export function priceFromMargin(cost: number, marginPct: number, roundTo: number): number {
  const raw = cost / (1 - Math.min(95, Math.max(0, marginPct)) / 100);
  if (!(roundTo > 0)) return Math.round(raw * 100) / 100;
  return Math.round(raw / roundTo + 1e-9) * roundTo;
}

type CostSpec = { unitCost: number; costUsd?: number; landed?: boolean };
export function resolveCost(s: CostSpec, p: Pick<ProgrammeInput, 'fxRate' | 'landedFactor'>): number {
  return s.costUsd !== undefined ? s.costUsd * p.fxRate * (s.landed ? p.landedFactor : 1) : s.unitCost;
}
type PriceSpec = { unitPrice: number; marginPct?: number | null };
export function resolvePrice(s: PriceSpec, cost: number, p: Pick<ProgrammeInput, 'roundTo'>): number {
  return s.marginPct !== undefined && s.marginPct !== null ? priceFromMargin(cost, s.marginPct, p.roundTo) : s.unitPrice;
}

/** Units deployed each month by the main rollout. */
export function deploymentCurve(p: ProgrammeInput): number[] {
  const out = zeros(p.horizonMonths);
  const drv = p.rollout.driver ? (p.drivers.find((d) => d.key === p.rollout.driver)?.value ?? 0) : 0;
  for (const ph of p.rollout.phases) {
    const units = ph.units ?? (ph.pct !== undefined ? (ph.pct / 100) * drv : 0);
    const a = Math.min(ph.startMonth, ph.endMonth);
    const b = Math.max(ph.startMonth, ph.endMonth);
    const span = b - a + 1;
    for (let m = a; m <= b; m++) if (m <= p.horizonMonths) out[m - 1]! += units / span;
  }
  return out;
}

function quantityCurve(q: Quantity, sharePct: number, p: ProgrammeInput, curve: number[]): number[] {
  const f = pct(sharePct);
  if (q.basis === 'ROLLOUT') return curve.map((u) => u * q.per * f);
  const total = (q.basis === 'DRIVER' ? (p.drivers.find((d) => d.key === q.driver)?.value ?? 0) * q.per : (q.fixed ?? 0)) * f;
  const out = zeros(p.horizonMonths);
  if (q.timing) {
    const a = Math.min(q.timing.startMonth, q.timing.endMonth);
    const b = Math.max(q.timing.startMonth, q.timing.endMonth);
    for (let m = a; m <= b; m++) if (m <= p.horizonMonths) out[m - 1]! += total / (b - a + 1);
    return out;
  }
  const deployed = sum(curve);
  if (deployed <= 0) {
    out[0] = total;
    return out;
  }
  return curve.map((u) => (total * u) / deployed);
}

export function runProgramme(p: ProgrammeInput): ProgrammeResult {
  const H = p.horizonMonths;
  const warnings: string[] = [];
  let spill = false;
  const curve = deploymentCurve(p);
  const esc = (rate: number, monthsIn: number) => Math.pow(1 + pct(rate), Math.floor(monthsIn / 12));

  const results: StreamResult[] = [];
  const credits: { stream: StreamResult; targets: string[] }[] = [];

  for (const s of p.streams) {
    const inflow = zeros(H);
    const outflow = zeros(H);
    let allowances = 0;
    let units = 0;
    let unitCost = 0;
    let unitPrice = 0;
    const put = (arr: number[], month: number, amt: number) => {
      if (!amt) return;
      const m = Math.max(1, month);
      if (m > H) {
        spill = true;
        return;
      }
      arr[m - 1]! += amt;
    };
    const billed = s.billing !== 'BUNDLED';

    if (s.enabled) {
      if (s.type === 'PROJECT') {
        unitCost = s.cost;
        unitPrice = s.price;
        const a = Math.min(s.costMonths.startMonth, s.costMonths.endMonth);
        const b = Math.max(s.costMonths.startMonth, s.costMonths.endMonth);
        for (let m = a; m <= b; m++) put(outflow, m, s.cost / (b - a + 1));
        if (billed) {
          const schedule = s.payments.length ? s.payments : [{ month: 1, pct: 100 }];
          for (const pay of schedule) put(inflow, pay.month, s.price * pct(pay.pct));
        }
      } else if (s.type === 'FIXED_RECURRING') {
        unitCost = s.monthlyCost;
        unitPrice = s.monthlyPrice;
        for (let k = 0; k < s.months; k++) {
          if (billed) put(inflow, s.startMonth + k, s.monthlyPrice * esc(p.escalationPct, k));
          put(outflow, s.startMonth + k, s.monthlyCost * esc(p.costEscalationPct, k));
        }
      } else {
        const q = quantityCurve(s.qty, s.sharePct, p, curve);
        units = sum(q);
        unitCost = resolveCost(s, p);
        if (s.type === 'UNIT_SALE') {
          unitPrice = resolvePrice(s, unitCost, p);
          q.forEach((n, i) => {
            if (!n) return;
            const month = i + 1;
            if (billed) for (const t of s.customerTerms) put(inflow, month + t.offset, n * unitPrice * pct(t.pct));
            for (const t of s.supplierTerms) put(outflow, month + t.offset, n * unitCost * pct(t.pct));
          });
        } else if (s.type === 'UNIT_RENTAL') {
          unitPrice = s.monthlyRent;
          q.forEach((n, i) => {
            if (!n) return;
            const month = i + 1;
            put(outflow, month, n * unitCost);
            for (let k = 0; k < s.termMonths; k++) {
              const rent = n * s.monthlyRent;
              if (billed) put(inflow, month + k, rent);
              const allow = (billed ? rent * pct(s.badDebtPct) : 0) + (n * unitCost * pct(s.warrantyPctPerYear)) / 12;
              put(outflow, month + k, allow);
              allowances += allow;
            }
          });
        } else {
          unitPrice = resolvePrice(s, unitCost, p);
          q.forEach((n, i) => {
            if (!n) return;
            const start = i + 1;
            const live = (k: number) => n * Math.pow(pct(s.renewalPct), Math.floor(k / 12));
            const term = s.openEnded ? H - start + 1 : s.termMonths;
            if (s.period === 'MONTH') {
              for (let k = 0; k < term; k++) {
                if (billed) put(inflow, start + k, live(k) * unitPrice * esc(p.escalationPct, k));
                put(outflow, start + k, live(k) * unitCost * esc(p.costEscalationPct, k));
              }
            } else {
              for (let k = 0; k < term; k += 12) {
                // A final part year (end of the term, or of the horizon for an evergreen service) is pro rata.
                const part = Math.min(12, term - k) / 12;
                if (billed) put(inflow, start + k, live(k) * unitPrice * part * esc(p.escalationPct, k));
                put(outflow, start + k, live(k) * unitCost * part * esc(p.costEscalationPct, k));
              }
            }
          });
        }
      }
    }

    const r: StreamResult = {
      key: s.key,
      label: s.label,
      group: s.group,
      type: s.type,
      enabled: s.enabled,
      billing: s.billing,
      units,
      unitCost,
      unitPrice,
      costStatus: s.costStatus,
      priceStatus: s.priceStatus,
      revenue: 0,
      cost: 0,
      allowances,
      gp: 0,
      gm: null,
      revenueWindow: 0,
      gpWindow: 0,
      inflow,
      outflow,
    };
    results.push(r);
    if (s.type === 'PROJECT' && s.enabled && billed && s.creditAgainst.length) credits.push({ stream: r, targets: s.creditAgainst });
  }
  if (spill) warnings.push(`Some cash flows fall after month ${H} and are left out. Lengthen the horizon to include them.`);

  // Fee credits: reduce the target streams' cash in, month by month, until the fee paid is used up.
  for (const c of credits) {
    let left = sum(c.stream.inflow);
    const targets = results.filter((r) => c.targets.includes(r.key));
    if (!targets.length) warnings.push(`“${c.stream.label}” is credited against streams that don't exist.`);
    for (let i = 0; i < H && left > 1e-9; i++) {
      for (const t of targets) {
        const take = Math.min(left, t.inflow[i]!);
        if (take <= 0) continue;
        t.inflow[i]! -= take;
        c.stream.inflow[i]! -= take;
        left -= take;
      }
    }
    if (left > 1 && targets.length) warnings.push(`R ${Math.round(left).toLocaleString('en-ZA')} of the “${c.stream.label}” credit is never used within the horizon.`);
  }

  const W = Math.min(p.windowMonths, H);
  for (const r of results) {
    r.revenue = sum(r.inflow);
    r.cost = sum(r.outflow);
    r.gp = r.revenue - r.cost;
    r.gm = ratio(r.gp, r.revenue);
    r.revenueWindow = sum(r.inflow.slice(0, W));
    r.gpWindow = r.revenueWindow - sum(r.outflow.slice(0, W));
  }

  // ── Funding cost ──
  const rate = pct(p.fundingRatePct) / 12;
  const rentals = results.filter((r) => r.type === 'UNIT_RENTAL');
  const fundingCost = zeros(H);
  const directNet = Array.from({ length: H }, (_, i) => sum(results.map((r) => r.inflow[i]! - r.outflow[i]!)));
  const bookNet = Array.from({ length: H }, (_, i) => sum(rentals.map((r) => r.inflow[i]! - r.outflow[i]!)));
  const fundedOn = p.fundingBasis === 'PROGRAMME' ? directNet : p.fundingBasis === 'RENTAL_BOOK' ? bookNet : null;
  const bookCum: number[] = [];
  let bal = 0;
  let bookBal = 0;
  for (let i = 0; i < H; i++) {
    if (fundedOn && rate > 0) {
      const interest = bal < 0 ? -bal * rate : 0;
      fundingCost[i] = interest;
      bal += fundedOn[i]! - interest;
    }
    bookBal += bookNet[i]! - (p.fundingBasis === 'RENTAL_BOOK' ? fundingCost[i]! : 0);
    bookCum.push(bookBal);
  }

  const net = directNet.map((x, i) => x - fundingCost[i]!);
  const cumulative = running(net);
  const inflow = Array.from({ length: H }, (_, i) => sum(results.map((r) => r.inflow[i]!)));
  const outflow = Array.from({ length: H }, (_, i) => sum(results.map((r) => r.outflow[i]!)));

  // ── Gates ──
  const probabilityByMonth = zeros(H).map((_, i) => p.gates.filter((g) => g.month <= i + 1 && g.probabilityPct !== undefined).reduce((acc, g) => acc * pct(g.probabilityPct!), 1));
  const hasGates = p.gates.some((g) => g.probabilityPct !== undefined);
  const riskNet = net.map((x, i) => x * probabilityByMonth[i]!);
  const riskCumulative = hasGates ? running(riskNet) : null;

  const monthlyRate = monthlyFromAnnualEffective(pct(p.discountRatePct));
  const shape = cashShape(cumulative);
  const revenue = sum(results.map((r) => r.revenue));
  const cost = sum(results.map((r) => r.cost));
  const allowances = sum(results.map((r) => r.allowances));
  const recurring = sum(results.filter((r) => r.type === 'UNIT_RECURRING' || r.type === 'FIXED_RECURRING' || r.type === 'UNIT_RENTAL').map((r) => r.revenue));
  const mrrSeries = Array.from({ length: H }, (_, i) => sum(results.filter((r) => r.type === 'UNIT_RECURRING' || r.type === 'FIXED_RECURRING' || r.type === 'UNIT_RENTAL').map((r) => r.inflow[i]!)));
  // Yearly-billed items land as one lump: spread them for the MRR figure.
  const yearly = results.filter((r) => r.type === 'UNIT_RECURRING' && p.streams.find((s) => s.key === r.key && s.type === 'UNIT_RECURRING' && s.period === 'YEAR'));
  const lumpy = Array.from({ length: H }, (_, i) => sum(yearly.map((r) => r.inflow[i]!)));
  const spreadYearly = zeros(H);
  lumpy.forEach((amt, i) => {
    for (let k = 0; k < 12 && i + k < H; k++) spreadYearly[i + k]! += amt / 12;
  });
  const peakMrr = Math.max(0, ...mrrSeries.map((x, i) => x - lumpy[i]! + spreadYearly[i]!));

  const confidence = { cost: byStatus(results, 'cost', 'costStatus'), revenue: byStatus(results, 'revenue', 'priceStatus') };

  const metrics: ProgrammeMetrics = {
    ...shape,
    npv: npvAt(monthlyRate, net),
    irr: irrOf(net, shape.peakFunding),
    probability: probabilityByMonth.at(-1) ?? 1,
    riskNpv: npvAt(monthlyRate, riskNet),
    riskCashProfit: sum(riskNet),
    recurringShare: ratio(recurring, revenue),
    peakMrr,
    units: sum(curve),
    confidence,
  };

  let book: BookMetrics | null = null;
  if (rentals.some((r) => r.units > 0)) {
    const bookFlows = bookNet.map((x, i) => x - (p.fundingBasis === 'RENTAL_BOOK' ? fundingCost[i]! : 0));
    const bs = cashShape(bookCum);
    book = {
      hardwareFunded: sum(rentals.map((r) => r.units * r.unitCost)),
      peakFunding: bs.peakFunding,
      peakMonth: bs.peakMonth,
      breakevenMonth: bs.breakevenMonth,
      revenue: sum(rentals.map((r) => r.revenue)),
      allowances: sum(rentals.map((r) => r.allowances)),
      fundingCost: p.fundingBasis === 'RENTAL_BOOK' ? sum(fundingCost) : 0,
      profitWindow: bookCum[W - 1] ?? 0,
      profitLife: bookCum.at(-1) ?? 0,
      npv: npvAt(monthlyRate, bookFlows),
      irr: irrOf(bookFlows, bs.peakFunding),
      cumulative: bookCum,
    };
  }

  const inflowByGroup = Object.fromEntries((['DEVELOPMENT', 'HARDWARE', 'RENTAL', 'RECURRING', 'FIXED'] as const).map((g) => [g, Array.from({ length: H }, (_, i) => sum(results.filter((r) => r.group === g).map((r) => r.inflow[i]!)))])) as Record<StreamGroup, number[]>;

  const totalFunding = sum(fundingCost);
  return {
    horizon: H,
    windowMonths: W,
    months: Array.from({ length: H }, (_, i) => i + 1),
    inflow,
    outflow,
    fundingCost,
    net,
    cumulative,
    riskCumulative,
    probabilityByMonth,
    deployed: curve,
    installed: running(curve),
    inflowByGroup,
    streams: results,
    totals: {
      revenue,
      cost,
      allowances,
      gp: revenue - cost,
      gm: ratio(revenue - cost, revenue),
      fundingCost: totalFunding,
      cashProfit: cumulative.at(-1) ?? 0,
      revenueWindow: sum(inflow.slice(0, W)),
      cashProfitWindow: cumulative[W - 1] ?? 0,
    },
    metrics,
    book,
    unitEconomics: unitEconomics(p),
    warnings,
  };
}

function running(a: readonly number[]): number[] {
  let c = 0;
  return a.map((x) => (c += x));
}

function cashShape(cum: readonly number[]) {
  let min = 0;
  let minMonth: number | null = null;
  cum.forEach((c, i) => {
    if (c < min - 1e-6) {
      min = c;
      minMonth = i + 1;
    }
  });
  let breakevenMonth: number | null = 1;
  for (let i = cum.length - 1; i >= 0; i--) {
    if (cum[i]! < -1e-6) {
      breakevenMonth = i === cum.length - 1 ? null : i + 2;
      break;
    }
  }
  // Lowest balance can be positive (cash never goes negative), unlike the peak funding figure.
  return { peakFunding: min < 0 ? -min : 0, peakMonth: minMonth, lowestBalance: cum.length ? Math.min(...cum) : 0, breakevenMonth };
}

function irrOf(flows: number[], peak: number): number | null {
  if (peak < 1 || !hasSignChange(flows)) return null;
  const m = periodicIrr(flows);
  return m === null ? null : annualFromMonthly(m);
}

function byStatus(rs: StreamResult[], field: 'cost' | 'revenue', st: 'costStatus' | 'priceStatus'): Record<Status, number> {
  const total = sum(rs.map((r) => Math.max(0, r[field])));
  const out: Record<Status, number> = { CONFIRMED: 0, ASSUMED: 0, TBC: 0 };
  if (total <= 0) return out;
  for (const r of rs) out[r[st]] += Math.max(0, r[field]) / total;
  return out;
}

/** One unit, bought against rented, plus what the per-unit services earn on it over their term. */
function unitEconomics(p: ProgrammeInput): UnitEconomics | null {
  const perUnit = (s: Stream) => s.type !== 'PROJECT' && s.type !== 'FIXED_RECURRING' && s.qty.basis === 'ROLLOUT';
  const sales = p.streams.filter((s): s is Extract<Stream, { type: 'UNIT_SALE' }> => s.type === 'UNIT_SALE' && perUnit(s) && s.billing === 'BILLED');
  const rental = p.streams.find((s): s is Extract<Stream, { type: 'UNIT_RENTAL' }> => s.type === 'UNIT_RENTAL' && perUnit(s));
  const services = p.streams.filter((s): s is Extract<Stream, { type: 'UNIT_RECURRING' }> => s.type === 'UNIT_RECURRING' && perUnit(s) && s.enabled && s.billing === 'BILLED');
  if (!sales.length && !rental && !services.length) return null;
  let buy: UnitEconomics['buy'] = null;
  if (sales.length) {
    const cost = sum(sales.map((s) => resolveCost(s, p) * s.qty.per));
    const price = sum(sales.map((s) => resolvePrice(s, resolveCost(s, p), p) * s.qty.per));
    buy = { price, cost, gp: price - cost, margin: ratio(price - cost, price) };
  }
  let rent: UnitEconomics['rent'] = null;
  if (rental) {
    const cost = resolveCost(rental, p) * rental.qty.per;
    const monthly = rental.monthlyRent * rental.qty.per;
    const revenue = monthly * rental.termMonths;
    const allowances = revenue * pct(rental.badDebtPct) + cost * pct(rental.warrantyPctPerYear) * (rental.termMonths / 12);
    rent = { monthly, term: rental.termMonths, revenue, cost, allowances, gp: revenue - cost - allowances, recoveryMonths: monthly > 0 ? Math.ceil(cost / monthly - 1e-9) : null, cashMultiple: ratio(revenue, cost) };
  }
  let recurringGpPerUnit = 0;
  let recurringMonthlyPerUnit = 0;
  for (const s of services) {
    const c = resolveCost(s, p);
    const pr = resolvePrice(s, c, p);
    const perMonth = s.period === 'MONTH' ? 1 : 1 / 12;
    recurringGpPerUnit += (pr - c) * perMonth * s.termMonths * s.qty.per;
    recurringMonthlyPerUnit += pr * perMonth * s.qty.per;
  }
  return { unitLabel: p.rollout.unitLabel, buy, rent, recurringGpPerUnit, recurringMonthlyPerUnit };
}
