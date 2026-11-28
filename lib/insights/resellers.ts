import 'server-only';
import type { Prisma } from '@prisma/client';
import { can } from '@/lib/auth/permissions';
import { monthKey } from '@/lib/coverage/engine';
import { prisma } from '@/lib/db';
import { resellerName, resellerScope } from '@/lib/resellers/access';
import { computePerformance, periodRange, type PerfChannel, type PerfDeal, type PeriodKey } from '@/lib/resellers/performance';
import type { CurrentUser } from '@/lib/session';
import { loadCoverage, loadInsights } from './data';

/**
 * League table data (brief §9.4): every reseller the user can see, plus Direct for Admin and
 * Management, on the bookings basis. Pass `resellerId` for a single reseller's profile.
 */
export async function loadResellerPerformance(user: CurrentUser, period: PeriodKey = '12m', resellerId?: string) {
  const viewAll = can(user.role, 'resellers.viewAll');
  const resellers = await prisma.reseller.findMany({ where: { ...resellerScope(user), ...(resellerId ? { id: resellerId } : {}) }, orderBy: { registeredName: 'asc' } });
  const channels: PerfChannel[] = resellers.map((r) => ({ key: r.id, label: resellerName(r), status: r.status, volumeTargetUnits: r.volumeTargetUnits, annuityTargetMrr: r.annuityTargetMrr === null ? null : Number(r.annuityTargetMrr) }));
  const includeDirect = viewAll && !resellerId;
  if (includeDirect) channels.unshift({ key: 'direct', label: 'Direct', status: null, volumeTargetUnits: null, annuityTargetMrr: null });

  const where: Prisma.DealWhereInput = { OR: [...(includeDirect ? [{ channel: 'DIRECT' as const }] : []), { channel: 'RESELLER', resellerId: { in: resellers.map((r) => r.id) } }] };
  const [insights, history, coverage] = await Promise.all([
    loadInsights(where),
    prisma.dealStageChange.findMany({ where: { deal: { isCurrentVersion: true, ...where } }, select: { dealId: true, toStage: true, changedAt: true }, orderBy: { changedAt: 'asc' } }),
    loadCoverage(),
  ]);
  const byDeal = new Map<string, { toStage: string; changedAt: Date }[]>();
  for (const h of history) byDeal.set(h.dealId, [...(byDeal.get(h.dealId) ?? []), h]);

  const deals: PerfDeal[] = insights.map((i) => {
    const d = i.deal;
    const hs = byDeal.get(d.id) ?? [];
    const signed = hs.find((h) => h.toStage === 'SIGNED')?.changedAt ?? (d.stage === 'SIGNED' ? d.stageChangedAt : d.contractStartDate);
    const wasSigned = d.stage === 'SIGNED' || (d.stage === 'LAPSED' && !!d.contractStartDate) || hs.some((h) => h.toStage === 'SIGNED');
    const signedAt = wasSigned ? (signed ?? d.stageChangedAt).toISOString() : null;
    const lapsedAt = d.stage === 'LAPSED' && wasSigned ? d.stageChangedAt.toISOString() : null;
    const closedAt = d.stage === 'LOST' ? d.stageChangedAt.toISOString() : signedAt;
    const r = i.result;
    return {
      channelKey: i.channelKey,
      stage: d.stage,
      signedAt,
      lapsedAt,
      closedAt,
      reachedProposed: hs.some((h) => ['PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH', 'SIGNED'].includes(h.toStage)) || wasSigned,
      lastActivityAt: [d.updatedAt, d.stageChangedAt, d.createdAt].reduce((m, x) => (x > m ? x : m)).toISOString(),
      structure: i.structure,
      revenue: r ? { hardware: r.revenue.hardware, annuity: r.revenue.annuity } : { hardware: 0, annuity: 0 },
      gp: r ? { hardware: r.grossProfit.hardware, annuity: r.grossProfit.annuity } : { hardware: 0, annuity: 0 },
      mrr: i.mrr,
      units: r ? r.units : (d.estUnits ?? 0),
      contractStart: wasSigned ? monthKey(d.contractStartDate ?? signed ?? d.stageChangedAt) : null,
      termMonths: i.draft?.termMonths ?? 36,
    };
  });

  const today = new Date().toISOString().slice(0, 10);
  const { from, to } = periodRange(period, today);
  const rows = computePerformance({ channels, deals, from, to, today, coverage: new Map(coverage.byChannel.map((c) => [c.key, c.amount])) });
  return { rows, period, from, to, viewAll, unmodelledSigned: insights.filter((i) => i.deal.stage === 'SIGNED' && !i.result).length };
}

export type ResellerPerformance = Awaited<ReturnType<typeof loadResellerPerformance>>;
