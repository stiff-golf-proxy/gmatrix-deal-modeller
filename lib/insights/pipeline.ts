import 'server-only';
import { can } from '@/lib/auth/permissions';
import { addMonths, monthKey } from '@/lib/coverage/engine';
import { prisma } from '@/lib/db';
import type { CurrentUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { STAGE_LABEL } from '@/lib/stages';
import { loadCoverage, loadInsights, OPEN_STAGES } from './data';

export interface PipelineRow {
  id: string;
  reference: string;
  title: string;
  customer: string;
  channel: string;
  owner: string;
  ownerId: string;
  stage: string;
  stageLabel: string;
  structure: 'SALE' | 'RENTAL' | 'CUSTOM' | null;
  closeDate: string | null;
  closeMonth: string | null;
  probability: number;
  probabilityOverridden: boolean;
  hardware: number;
  annuity: number; // recurring revenue over the term
  mrr: number;
  gp: number | null;
  tcv: number;
  weighted: number;
  modelled: boolean;
  daysInStage: number;
  stalled: boolean;
  closePast: boolean;
  nextAction: string | null;
  nextActionDue: string | null;
  overdue: boolean;
}

/** Pipeline page data (brief §6.2): one record per open opportunity, plus the headline figures. */
export async function loadPipeline(user: CurrentUser, periodDays = 90) {
  const viewAll = can(user.role, 'deals.viewAll');
  const scope = viewAll ? {} : { ownerId: user.id };
  const assumptions = await getSetting('assumptions');
  const now = new Date();
  const today = new Date(now.toDateString());
  const [open, coverage] = await Promise.all([loadInsights({ ...scope, stage: { in: OPEN_STAGES } }), loadCoverage(now)]);

  const rows: PipelineRow[] = open.map((i) => {
    const d = i.deal;
    const annuity = i.result ? i.result.revenue.annuity : i.mrr * 36;
    const daysInStage = Math.floor((now.getTime() - d.stageChangedAt.getTime()) / 86_400_000);
    return {
      id: d.id,
      reference: d.reference,
      title: d.title,
      customer: d.customer?.companyName ?? i.channelLabel,
      channel: i.channelLabel,
      owner: d.owner.name,
      ownerId: d.owner.id,
      stage: d.stage,
      stageLabel: STAGE_LABEL[d.stage],
      structure: i.structure,
      closeDate: d.expectedCloseDate?.toISOString() ?? null,
      closeMonth: d.expectedCloseDate ? monthKey(d.expectedCloseDate) : null,
      probability: i.probability,
      probabilityOverridden: d.probabilityPct !== null,
      hardware: i.hardware,
      annuity,
      mrr: i.mrr,
      gp: i.gp,
      tcv: i.tcv,
      weighted: i.tcv * i.probability,
      modelled: i.modelled,
      daysInStage,
      stalled: daysInStage > assumptions.stalledDealDays,
      closePast: !!d.expectedCloseDate && d.expectedCloseDate < today,
      nextAction: d.nextAction,
      nextActionDue: d.nextActionDue?.toISOString() ?? null,
      overdue: !!d.nextActionDue && d.nextActionDue < today,
    };
  });

  const sum = (f: (r: PipelineRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const total = { value: sum((r) => r.tcv), hardware: sum((r) => r.hardware), annuity: sum((r) => r.annuity) };
  const weighted = { value: sum((r) => r.weighted), hardware: sum((r) => r.hardware * r.probability), annuity: sum((r) => r.annuity * r.probability), mrr: sum((r) => r.mrr * r.probability), gp: sum((r) => (r.gp ?? 0) * r.probability) };

  // Win rate, cycle and size over the period (closed deals only).
  const since = new Date(now.getTime() - periodDays * 86_400_000);
  const closed = await prisma.deal.findMany({ where: { ...scope, isCurrentVersion: true, stage: { in: ['SIGNED', 'LOST'] }, stageChangedAt: { gte: since } }, select: { id: true, stage: true, createdAt: true, stageChangedAt: true } });
  const won = closed.filter((c) => c.stage === 'SIGNED');
  const wonInsights = won.length ? await loadInsights({ id: { in: won.map((w) => w.id) } }) : [];

  // Forecast: next 12 months by expected close month.
  const thisMonth = monthKey(now);
  const forecast = Array.from({ length: 12 }, (_, k) => {
    const m = addMonths(thisMonth, k);
    const rs = rows.filter((r) => r.closeMonth === m);
    return {
      month: m,
      count: rs.length,
      hardware: rs.reduce((s, r) => s + r.hardware, 0),
      hardwareW: rs.reduce((s, r) => s + r.hardware * r.probability, 0),
      mrr: rs.reduce((s, r) => s + r.mrr, 0),
      mrrW: rs.reduce((s, r) => s + r.mrr * r.probability, 0),
      gp: rs.reduce((s, r) => s + (r.gp ?? 0), 0),
      gpW: rs.reduce((s, r) => s + (r.gp ?? 0) * r.probability, 0),
    };
  });
  const undated = rows.filter((r) => !r.closeMonth || r.closeMonth < thisMonth || r.closeMonth > addMonths(thisMonth, 11)).length;

  const next12 = coverage.result.points.filter((p) => p.month >= thisMonth && p.month <= addMonths(thisMonth, 12));
  return {
    rows,
    total,
    weighted,
    annuityShare: total.value ? total.annuity / total.value : null,
    coverageNow: coverage.result.current.ratio,
    // Projection includes everyone's open deals, so it's only shown to people who can see them all.
    coverageProjected: !viewAll ? null : next12.reduce((m, p) => Math.max(m, p.projectedRatio ?? 0), coverage.result.current.projectedRatio ?? 0),
    winRate: closed.length ? won.length / closed.length : null,
    avgCycleDays: won.length ? won.reduce((s, w) => s + (w.stageChangedAt.getTime() - w.createdAt.getTime()) / 86_400_000, 0) / won.length : null,
    avgDealSize: wonInsights.length ? wonInsights.reduce((s, i) => s + i.tcv, 0) / wonInsights.length : null,
    closedCount: closed.length,
    stalled: rows.filter((r) => r.stalled).length,
    overdue: rows.filter((r) => r.overdue).length,
    closePast: rows.filter((r) => r.closePast).length,
    forecast,
    undated,
    stalledDays: assumptions.stalledDealDays,
    periodDays,
    viewAll,
  };
}

export type PipelineData = Awaited<ReturnType<typeof loadPipeline>>;
