/**
 * Reseller performance (brief §9.4). Pure: deal facts in, league-table rows out.
 *
 * Basis (decision 2026-11-28): **bookings** — deals signed in the period count at full contract value,
 * the same basis as the Portfolio dashboard, so the figures reconcile. Every revenue and GP figure is
 * split into Hardware and Annuity.
 */

export interface Split {
  hardware: number;
  annuity: number;
  total: number;
}

export interface PerfDeal {
  channelKey: string;
  stage: string;
  /** Date the deal was signed (ISO), if it ever was. */
  signedAt: string | null;
  /** Date it lapsed after signing (churn), if it did. */
  lapsedAt: string | null;
  /** Date it was won or lost, for the win rate. */
  closedAt: string | null;
  reachedProposed: boolean;
  /** Latest change of any kind (created, edited, stage moved). */
  lastActivityAt: string;
  structure: 'SALE' | 'RENTAL' | 'CUSTOM' | null;
  revenue: { hardware: number; annuity: number };
  gp: { hardware: number; annuity: number };
  mrr: number;
  units: number;
  contractStart: string | null; // YYYY-MM
  termMonths: number;
}

export interface PerfChannel {
  key: string;
  label: string;
  status: string | null; // reseller status; null for Direct
  volumeTargetUnits: number | null; // per year
  annuityTargetMrr: number | null; // contracted MRR book
}

export interface PerfRow {
  key: string;
  label: string;
  status: string | null;
  bookings: number;
  revenue: Split;
  gp: Split;
  margin: { hardware: number | null; annuity: number | null; total: number | null };
  annuityShare: number | null; // annuity revenue / total revenue
  annuityGpShare: number | null;
  mrrBooked: number;
  mrrBook: number; // contracted MRR in force today
  units: { sold: number; onAnnuity: number };
  mix: { sale: number; rental: number; custom: number };
  avgDealSize: number | null;
  winRate: number | null;
  closed: number;
  lapses: { count: number; mrr: number };
  targets: { units12m: number; volumeTarget: number | null; volumePct: number | null; annuityTarget: number | null; annuityPct: number | null };
  coverage: { amount: number; share: number | null };
  trend: { month: string; mrr: number }[];
  prevAnnuityShare: number | null;
  lastActivityAt: string | null;
  flags: ('BELOW_TARGET' | 'FALLING_ANNUITY_SHARE' | 'INACTIVE')[];
}

const split = (h: number, a: number): Split => ({ hardware: h, annuity: a, total: h + a });
const ratio = (a: number, b: number) => (b ? a / b : null);
const inRange = (iso: string | null, from: string, to: string) => !!iso && iso >= from && iso <= to;

export function monthAdd(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Contracted MRR in force in month `ym`: signed, started, within term, not lapsed by then. */
export function mrrInForce(d: PerfDeal, ym: string): number {
  if (!d.signedAt || !d.contractStart || !d.mrr) return 0;
  if (ym < d.contractStart || ym > monthAdd(d.contractStart, d.termMonths - 1)) return 0;
  if (d.lapsedAt && ym >= d.lapsedAt.slice(0, 7)) return 0;
  return d.mrr;
}

export interface PerfInput {
  channels: PerfChannel[];
  deals: PerfDeal[];
  /** Inclusive ISO dates (YYYY-MM-DD). */
  from: string;
  to: string;
  today: string;
  /** Each channel's monthly contribution to the annuity book today (Overhead Coverage, §6.1). */
  coverage: Map<string, number>;
  inactiveDays?: number;
}

export function computePerformance(input: PerfInput): PerfRow[] {
  const { from, to, today } = input;
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  const prevTo = new Date(Date.parse(from) - 86_400_000).toISOString().slice(0, 10);
  const prevFrom = new Date(Date.parse(from) - days * 86_400_000).toISOString().slice(0, 10);
  const yearAgo = new Date(Date.parse(today) - 365 * 86_400_000).toISOString().slice(0, 10);
  const thisMonth = today.slice(0, 7);
  const coverageTotal = [...input.coverage.values()].reduce((s, v) => s + v, 0);
  const inactiveCut = new Date(Date.parse(today) - (input.inactiveDays ?? 90) * 86_400_000).toISOString().slice(0, 10);

  return input.channels.map((ch) => {
    const all = input.deals.filter((d) => d.channelKey === ch.key);
    const booked = all.filter((d) => inRange(d.signedAt?.slice(0, 10) ?? null, from, to));
    const prevBooked = all.filter((d) => inRange(d.signedAt?.slice(0, 10) ?? null, prevFrom, prevTo));
    const sum = (ds: PerfDeal[], f: (d: PerfDeal) => number) => ds.reduce((s, d) => s + f(d), 0);
    const revenue = split(sum(booked, (d) => d.revenue.hardware), sum(booked, (d) => d.revenue.annuity));
    const gp = split(sum(booked, (d) => d.gp.hardware), sum(booked, (d) => d.gp.annuity));
    const prevRev = split(sum(prevBooked, (d) => d.revenue.hardware), sum(prevBooked, (d) => d.revenue.annuity));
    const closed = all.filter((d) => d.reachedProposed && inRange(d.closedAt?.slice(0, 10) ?? null, from, to));
    const won = closed.filter((d) => d.signedAt);
    const lapsed = all.filter((d) => d.signedAt && inRange(d.lapsedAt?.slice(0, 10) ?? null, from, to));
    const units12m = sum(all.filter((d) => inRange(d.signedAt?.slice(0, 10) ?? null, yearAgo, today)), (d) => d.units);
    const mrrBook = sum(all, (d) => mrrInForce(d, thisMonth));
    const volumePct = ch.volumeTargetUnits ? units12m / ch.volumeTargetUnits : null;
    const annuityPct = ch.annuityTargetMrr ? mrrBook / ch.annuityTargetMrr : null;
    const annuityShare = ratio(revenue.annuity, revenue.total);
    const prevAnnuityShare = ratio(prevRev.annuity, prevRev.total);
    const lastActivityAt = all.reduce<string | null>((m, d) => (!m || d.lastActivityAt > m ? d.lastActivityAt : m), null);
    const coverageAmount = input.coverage.get(ch.key) ?? 0;

    const flags: PerfRow['flags'] = [];
    if ((volumePct !== null && volumePct < 1) || (annuityPct !== null && annuityPct < 1)) flags.push('BELOW_TARGET');
    if (annuityShare !== null && prevAnnuityShare !== null && annuityShare < prevAnnuityShare - 0.05) flags.push('FALLING_ANNUITY_SHARE');
    if (ch.status === 'ACTIVE' && (!lastActivityAt || lastActivityAt.slice(0, 10) < inactiveCut)) flags.push('INACTIVE');

    return {
      key: ch.key,
      label: ch.label,
      status: ch.status,
      bookings: booked.length,
      revenue,
      gp,
      margin: { hardware: ratio(gp.hardware, revenue.hardware), annuity: ratio(gp.annuity, revenue.annuity), total: ratio(gp.total, revenue.total) },
      annuityShare,
      annuityGpShare: gp.total > 0 ? gp.annuity / gp.total : null,
      mrrBooked: sum(booked, (d) => d.mrr),
      mrrBook,
      units: { sold: sum(booked.filter((d) => d.structure !== 'RENTAL'), (d) => d.units), onAnnuity: sum(booked.filter((d) => d.structure === 'RENTAL'), (d) => d.units) },
      mix: { sale: booked.filter((d) => d.structure === 'SALE').length, rental: booked.filter((d) => d.structure === 'RENTAL').length, custom: booked.filter((d) => d.structure === 'CUSTOM').length },
      avgDealSize: booked.length ? revenue.total / booked.length : null,
      winRate: closed.length ? won.length / closed.length : null,
      closed: closed.length,
      lapses: { count: lapsed.length, mrr: sum(lapsed, (d) => d.mrr) },
      targets: { units12m, volumeTarget: ch.volumeTargetUnits, volumePct, annuityTarget: ch.annuityTargetMrr, annuityPct },
      coverage: { amount: coverageAmount, share: coverageTotal ? coverageAmount / coverageTotal : null },
      trend: Array.from({ length: 12 }, (_, k) => {
        const m = monthAdd(thisMonth, k - 11);
        return { month: m, mrr: sum(all, (d) => mrrInForce(d, m)) };
      }),
      prevAnnuityShare,
      lastActivityAt,
      flags,
    };
  });
}

export type PeriodKey = '3m' | '12m' | 'ytd' | 'all';
export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: '3m', label: '3 mo' },
  { key: '12m', label: '12 mo' },
  { key: 'ytd', label: 'YTD' },
  { key: 'all', label: 'All time' },
];

export function periodRange(key: PeriodKey, today: string): { from: string; to: string } {
  const back = (d: number) => new Date(Date.parse(today) - d * 86_400_000).toISOString().slice(0, 10);
  if (key === '3m') return { from: back(91), to: today };
  if (key === 'ytd') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (key === 'all') return { from: '2000-01-01', to: today };
  return { from: back(364), to: today };
}
