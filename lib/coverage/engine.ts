/**
 * Overhead Coverage (brief §6.1). Pure: inputs → monthly series and headline figures.
 *
 * Contracted annuity contribution = opening book + each Signed deal's monthly recurring fees net of
 * direct monthly costs and funder repayments (the engine's `annuityContribution`), placed from the
 * contract start date and dropping off at contract end or when the deal lapsed.
 * Coverage = contracted contribution ÷ monthly overheads. The weighted pipeline is shown separately.
 */

export type MonthKey = string; // YYYY-MM

export const monthKey = (d: Date): MonthKey => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
export function addMonths(k: MonthKey, n: number): MonthKey {
  const [y, m] = k.split('-').map(Number) as [number, number];
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
export function monthsBetween(a: MonthKey, b: MonthKey): number {
  const [ya, ma] = a.split('-').map(Number) as [number, number];
  const [yb, mb] = b.split('-').map(Number) as [number, number];
  return yb * 12 + mb - (ya * 12 + ma);
}

export interface OverheadLine {
  monthlyAmount: number;
  from: MonthKey;
  to: MonthKey | null; // inclusive
}

export interface ContractStream {
  id: string;
  /** First billed month of the contract. */
  start: MonthKey;
  /** Contribution for billed month 1, 2, … (already net of direct monthly costs and funder repayments). */
  contribution: number[];
  /** Contract stops counting from this month (lapsed / terminated), if any. */
  endedFrom?: MonthKey | null;
  rentalUnits: number;
  /** For the weighted pipeline only: probability 0–1. */
  probability?: number;
}

export interface CoverageInput {
  today: MonthKey;
  overheads: OverheadLine[];
  opening: { monthly: number; from: MonthKey } | null;
  signed: ContractStream[];
  pipeline: ContractStream[];
  target: MonthKey | null;
  historyMonths?: number;
  forwardMonths?: number;
}

export interface CoveragePoint {
  month: MonthKey;
  overheads: number;
  opening: number;
  contracted: number; // opening + signed deals
  weightedPipeline: number;
  ratio: number | null;
  projectedRatio: number | null;
}

export interface CoverageResult {
  points: CoveragePoint[];
  current: CoveragePoint;
  gap: number;
  avgContributionPerRentalUnit: number | null;
  unitsNeeded: number | null;
  onTrack: null | { target: MonthKey; projectedRatioAtTarget: number | null; reaches: boolean; firstMonthAt100: MonthKey | null };
  rollOffs: { month: MonthKey; amount: number }[];
}

export function overheadsFor(lines: OverheadLine[], m: MonthKey): number {
  return lines.filter((l) => l.from <= m && (l.to === null || m <= l.to)).reduce((s, l) => s + l.monthlyAmount, 0);
}

function streamValue(s: ContractStream, m: MonthKey): number {
  if (s.endedFrom && m >= s.endedFrom) return 0;
  const idx = monthsBetween(s.start, m); // 0 → billed month 1
  return idx >= 0 && idx < s.contribution.length ? s.contribution[idx]! : 0;
}

export function computeCoverage(input: CoverageInput): CoverageResult {
  const history = input.historyMonths ?? 12;
  const forward = input.forwardMonths ?? 36;
  const first = addMonths(input.today, -history);
  const points: CoveragePoint[] = [];
  for (let i = 0; i <= history + forward; i++) {
    const m = addMonths(first, i);
    const overheads = overheadsFor(input.overheads, m);
    const opening = input.opening && m >= input.opening.from ? input.opening.monthly : 0;
    const contracted = opening + input.signed.reduce((s, d) => s + streamValue(d, m), 0);
    // Pipeline only counts from today forward.
    const weightedPipeline = m >= input.today ? input.pipeline.reduce((s, d) => s + streamValue(d, m) * (d.probability ?? 0), 0) : 0;
    points.push({
      month: m,
      overheads,
      opening,
      contracted,
      weightedPipeline,
      ratio: overheads > 0 ? contracted / overheads : null,
      projectedRatio: overheads > 0 ? (contracted + weightedPipeline) / overheads : null,
    });
  }
  const current = points.find((p) => p.month === input.today)!;
  const gap = Math.max(0, current.overheads - current.contracted);

  // Average contribution per rental unit, from signed deals' first billed month.
  const withUnits = input.signed.filter((s) => s.rentalUnits > 0 && s.contribution.length > 0);
  const totalUnits = withUnits.reduce((s, d) => s + d.rentalUnits, 0);
  const avg = totalUnits > 0 ? withUnits.reduce((s, d) => s + d.contribution[0]!, 0) / totalUnits : null;

  let onTrack: CoverageResult['onTrack'] = null;
  if (input.target) {
    const atTarget = points.find((p) => p.month === input.target) ?? null;
    const firstAt100 = points.find((p) => p.month >= input.today && (p.projectedRatio ?? 0) >= 1)?.month ?? null;
    const projected = atTarget?.projectedRatio ?? null;
    onTrack = { target: input.target, projectedRatioAtTarget: projected, reaches: firstAt100 !== null && firstAt100 <= input.target, firstMonthAt100: firstAt100 };
  }

  // Months where signed contribution drops (contracts ending) — renewal prompts.
  const rollOffs: CoverageResult['rollOffs'] = [];
  for (let i = 1; i < points.length; i++) {
    const drop = points[i - 1]!.contracted - points[i]!.contracted;
    if (drop > 0.5 && points[i]!.month > input.today) rollOffs.push({ month: points[i]!.month, amount: drop });
  }

  return { points, current, gap, avgContributionPerRentalUnit: avg, unitsNeeded: avg && avg > 0 ? Math.ceil(gap / avg) : null, onTrack, rollOffs };
}
