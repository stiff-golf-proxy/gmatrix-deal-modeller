import 'server-only';
import type { DealStage } from '@prisma/client';
import { can } from '@/lib/auth/permissions';
import { addMonths, monthKey, monthsBetween } from '@/lib/coverage/engine';
import type { CurrentUser } from '@/lib/session';
import { STAGE_LABEL } from '@/lib/stages';
import { loadInsights, OPEN_STAGES, type DealInsight } from './data';

export interface Split {
  hardware: number;
  annuity: number;
  total: number;
}
const split = (h: number, a: number): Split => ({ hardware: h, annuity: a, total: h + a });

export interface ChannelRow {
  key: string;
  label: string;
  deals: number;
  revenue: Split;
  gp: Split;
  mrr: number;
}

/** Portfolio dashboard (brief §6): approved, sent and signed deals. Sales see only their own. */
export async function loadPortfolio(user: CurrentUser) {
  const scope = can(user.role, 'deals.viewAll') ? {} : { ownerId: user.id };
  const [book, open] = await Promise.all([
    loadInsights({ ...scope, stage: { in: ['APPROVED', 'SENT_TO_DRAFTSMITH', 'SIGNED'] as DealStage[] } }),
    loadInsights({ ...scope, stage: { in: OPEN_STAGES } }),
  ]);
  const modelled = book.filter((i): i is DealInsight & { result: NonNullable<DealInsight['result']> } => !!i.result);

  const channels = new Map<string, ChannelRow>();
  for (const i of modelled) {
    const r = i.result;
    const row = channels.get(i.channelKey) ?? { key: i.channelKey, label: i.channelLabel, deals: 0, revenue: split(0, 0), gp: split(0, 0), mrr: 0 };
    row.deals += 1;
    row.revenue = split(row.revenue.hardware + r.revenue.hardware, row.revenue.annuity + r.revenue.annuity);
    row.gp = split(row.gp.hardware + r.grossProfit.hardware, row.gp.annuity + r.grossProfit.annuity);
    row.mrr += r.mrr;
    channels.set(i.channelKey, row);
  }
  const rows = [...channels.values()].sort((a, b) => (a.key === 'direct' ? -1 : b.key === 'direct' ? 1 : b.revenue.total - a.revenue.total));
  const total: ChannelRow = rows.reduce((t, r) => ({ ...t, deals: t.deals + r.deals, revenue: split(t.revenue.hardware + r.revenue.hardware, t.revenue.annuity + r.revenue.annuity), gp: split(t.gp.hardware + r.gp.hardware, t.gp.annuity + r.gp.annuity), mrr: t.mrr + r.mrr }), { key: 'all', label: 'All channels', deals: 0, revenue: split(0, 0), gp: split(0, 0), mrr: 0 });

  // Annuity book over time: contracted monthly recurring fees of signed deals, 12 months back, 24 forward.
  const today = monthKey(new Date());
  const months = Array.from({ length: 37 }, (_, k) => addMonths(today, k - 12));
  const signed = modelled.filter((i) => i.deal.stage === 'SIGNED');
  const mrrSeries = months.map((m) => ({
    month: m,
    mrr: signed.reduce((s, i) => {
      const start = monthKey(i.deal.contractStartDate ?? i.deal.stageChangedAt);
      const idx = monthsBetween(start, m) + 1; // billed month index into result.months
      const row = idx >= 1 ? i.result.months[idx] : undefined;
      return s + (row ? row.inflowAnnuity : 0);
    }, 0),
  }));

  // Mix of structures by contract value.
  const mix = { SALE: 0, RENTAL: 0, CUSTOM: 0 };
  const mixCount = { SALE: 0, RENTAL: 0, CUSTOM: 0 };
  for (const i of modelled) {
    mix[i.result.type] += i.result.tcv;
    mixCount[i.result.type] += 1;
  }

  // Cash G Matrix put into hardware (month-0 own-cash outflow incl. deposits) and what is still owed to funders.
  let cashCommitted = 0;
  let funderExposure = 0;
  for (const i of modelled) {
    cashCommitted += i.result.months[0]?.outflowHardwarePurchase ?? 0;
    const sched = i.result.funderSchedule;
    if (sched?.length) {
      const start = monthKey(i.deal.contractStartDate ?? i.deal.stageChangedAt);
      const elapsed = i.deal.stage === 'SIGNED' ? monthsBetween(start, today) : 0;
      const paid = sched.filter((r) => r.month <= elapsed);
      funderExposure += paid.length ? Math.max(0, paid.at(-1)!.closing) : sched[0]!.opening;
    }
  }

  // Pipeline by stage.
  const byStage = OPEN_STAGES.map((stage) => {
    const ds = open.filter((i) => i.deal.stage === stage);
    return { stage, label: STAGE_LABEL[stage], count: ds.length, value: ds.reduce((s, i) => s + i.tcv, 0), weighted: ds.reduce((s, i) => s + i.tcv * i.probability, 0) };
  });

  return {
    rows,
    total,
    signedMrr: signed.reduce((s, i) => s + i.result.mrr, 0),
    approvedMrr: modelled.filter((i) => i.deal.stage !== 'SIGNED').reduce((s, i) => s + i.result.mrr, 0),
    mrrSeries,
    today,
    mix,
    mixCount,
    cashCommitted,
    funderExposure,
    byStage,
    dealCount: book.length,
  };
}

export type PortfolioData = Awaited<ReturnType<typeof loadPortfolio>>;
