import 'server-only';
import type { DealStage, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { scenarioToDraft } from '@/lib/deals/repo';
import { toEngineInput, type ScenarioDraft } from '@/lib/deals/scenario';
import { runScenario, type ScenarioResult } from '@/lib/engine';
import { getSetting } from '@/lib/settings';
import { parseProgramme, runProgramme } from '@/lib/programme';
import { computeCoverage, monthKey, addMonths, type ContractStream } from '@/lib/coverage/engine';

export const OPEN_STAGES: DealStage[] = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH'];

const include = {
  customer: { select: { id: true, companyName: true } },
  reseller: { select: { id: true, registeredName: true, tradingName: true } },
  owner: { select: { id: true, name: true } },
  scenarios: { include: { lines: true, additionalCosts: true } },
} satisfies Prisma.DealInclude;

export type DealRow = Prisma.DealGetPayload<{ include: typeof include }>;

export interface DealInsight {
  deal: DealRow;
  draft: ScenarioDraft | null;
  result: ScenarioResult | null;
  /** Modelled values when a scenario exists, otherwise the quick-add estimates. */
  hardware: number;
  mrr: number;
  gp: number | null;
  tcv: number;
  modelled: boolean;
  structure: 'SALE' | 'RENTAL' | 'CUSTOM' | null;
  /** Set when the figures come from the deal's opportunity model (no quote scenario to run). */
  /** Revenue streams are named products (tags, repeaters, subscriptions); used to split by product. */
  programme: { revenue: number; horizonMonths: number; costConfirmed: number; streams: { label: string; revenue: number }[] } | null;
  probability: number; // 0–1
  channelKey: string; // 'direct' or reseller id
  channelLabel: string;
}

/** Load deals and run each one's selected scenario through the engine (same numbers as everywhere else). */
export async function loadInsights(where: Prisma.DealWhereInput): Promise<DealInsight[]> {
  const [deals, assumptions] = await Promise.all([prisma.deal.findMany({ where: { isCurrentVersion: true, ...where }, include, orderBy: { updatedAt: 'desc' } }), getSetting('assumptions')]);
  return deals.map((deal) => {
    const sel = deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
    const draft = sel ? scenarioToDraft(sel) : null;
    let result: ScenarioResult | null = null;
    if (draft && draft.lines.length) {
      try {
        result = runScenario(toEngineInput(draft));
      } catch {
        result = null;
      }
    }
    // No runnable quote scenario: use the opportunity model if the deal has one.
    let programme: DealInsight['programme'] = null;
    let programmeGp: number | null = null;
    if (!result && deal.programme) {
      try {
        const r = runProgramme(parseProgramme(deal.programme));
        const confirmed = r.metrics.confidence.cost;
        programme = { revenue: r.totals.revenue, horizonMonths: r.horizon, costConfirmed: confirmed.CONFIRMED ?? 0, streams: r.streams.filter((s) => s.enabled && s.revenue > 0).map((s) => ({ label: s.label, revenue: s.revenue })) };
        programmeGp = r.totals.gp;
      } catch {
        programme = null;
      }
    }
    const stageProb = (assumptions.stageProbabilities as Record<string, number>)[deal.stage] ?? 0;
    const probability = deal.stage === 'LOST' || deal.stage === 'LAPSED' ? 0 : (deal.probabilityPct ?? stageProb) / 100;
    const reseller = deal.reseller;
    return {
      deal,
      draft,
      result,
      hardware: result ? result.revenue.hardware : Number(deal.estHardwareValue ?? 0),
      mrr: result ? result.mrr : Number(deal.estMrr ?? 0),
      gp: result ? result.grossProfit.total : programmeGp,
      tcv: result ? result.tcv : programme ? programme.revenue : Number(deal.estHardwareValue ?? 0) + Number(deal.estMrr ?? 0) * 36,
      modelled: !!result || !!programme,
      structure: draft?.type ?? null,
      programme,
      probability,
      channelKey: deal.channel === 'RESELLER' && reseller ? reseller.id : 'direct',
      channelLabel: deal.channel === 'RESELLER' && reseller ? (reseller.tradingName ?? reseller.registeredName) : 'Direct',
    };
  });
}

function contributionStream(i: DealInsight, start: string, probability?: number): ContractStream {
  const contribution = i.result ? i.result.months.slice(1).map((m) => m.annuityContribution) : Array(36).fill(i.mrr);
  const rentalUnits = i.result && i.structure !== 'SALE' ? i.result.units : 0;
  return { id: i.deal.id, start, contribution, rentalUnits, probability };
}

/** Overhead Coverage from the database (brief §6.1). Used by Overview, Pipeline and (later) the Advisor. */
export async function loadCoverage(today = new Date(), extraSigned: ContractStream[] = []) {
  const todayKey = monthKey(today);
  const [overheadRows, opening, coverageSetting, signed, open] = await Promise.all([
    prisma.overheadLine.findMany({ orderBy: { effectiveFrom: 'asc' } }),
    prisma.openingAnnuityBook.findFirst({ orderBy: { updatedAt: 'desc' } }),
    getSetting('coverage'),
    loadInsights({ OR: [{ stage: 'SIGNED' }, { stage: 'LAPSED', contractStartDate: { not: null } }] }),
    loadInsights({ stage: { in: OPEN_STAGES } }),
  ]);
  const signedStreams = signed.map((i) => {
    const start = monthKey(i.deal.contractStartDate ?? i.deal.stageChangedAt);
    return { ...contributionStream(i, start), endedFrom: i.deal.stage === 'LAPSED' ? monthKey(i.deal.stageChangedAt) : null };
  });
  const pipelineStreams = open.map((i) => contributionStream(i, i.deal.expectedCloseDate ? addMonths(monthKey(i.deal.expectedCloseDate), 1) : addMonths(todayKey, 2), i.probability));
  const result = computeCoverage({
    today: todayKey,
    overheads: overheadRows.map((o) => ({ monthlyAmount: Number(o.monthlyAmount), from: monthKey(o.effectiveFrom), to: o.effectiveTo ? monthKey(o.effectiveTo) : null })),
    opening: opening ? { monthly: Number(opening.monthlyContribution), from: monthKey(opening.asAt) } : null,
    signed: [...signedStreams, ...extraSigned],
    pipeline: pipelineStreams.filter((p) => !extraSigned.some((x) => x.id === p.id)),
    target: coverageSetting.targetDate ? coverageSetting.targetDate.slice(0, 7) : null,
  });
  // Each signed deal's share of the book today (for reseller contribution, step 10a).
  const byChannel = new Map<string, { key: string; label: string; amount: number }>();
  for (const i of signed) {
    const s = signedStreams.find((x) => x.id === i.deal.id)!;
    const idx = (() => {
      const [ya, ma] = s.start.split('-').map(Number) as [number, number];
      const [yb, mb] = todayKey.split('-').map(Number) as [number, number];
      return yb * 12 + mb - (ya * 12 + ma);
    })();
    const amount = s.endedFrom && todayKey >= s.endedFrom ? 0 : (s.contribution[idx] ?? 0);
    const prev = byChannel.get(i.channelKey) ?? { key: i.channelKey, label: i.channelLabel, amount: 0 };
    byChannel.set(i.channelKey, { key: i.channelKey, label: prev.label, amount: prev.amount + amount });
  }
  return { result, opening, overheadRows, target: coverageSetting.targetDate, signedCount: signed.filter((s) => s.deal.stage === 'SIGNED').length, byChannel: [...byChannel.values()] };
}

/**
 * What signing one scenario would do to Overhead Coverage (brief §11.1: "This rental deal moves
 * coverage from 41% to 46%"). Coverage counts signed contracts only, so the deal is added as signed,
 * starting the month after it closes, and compared with today.
 */
export async function coverageImpact(opts: { id: string; result: ScenarioResult; structure: 'SALE' | 'RENTAL' | 'CUSTOM'; closeDate?: Date | null }) {
  const today = new Date();
  const start = addMonths(monthKey(opts.closeDate && opts.closeDate > today ? opts.closeDate : today), 1);
  const stream: ContractStream = { id: opts.id, start, contribution: opts.result.months.slice(1).map((m) => m.annuityContribution), rentalUnits: opts.structure === 'SALE' ? 0 : opts.result.units };
  const [before, after] = await Promise.all([loadCoverage(today), loadCoverage(today, [stream])]);
  const at = (r: typeof before, m: string) => r.result.points.find((p) => p.month === m) ?? null;
  const b = at(before, start);
  const a = at(after, start);
  return {
    overheadsMonthly: Math.round(before.result.current.overheads),
    coverageToday: before.result.current.ratio,
    fromMonth: start,
    coverageThatMonthWithout: b?.ratio ?? null,
    coverageThatMonthWith: a?.ratio ?? null,
    monthlyContributionAdded: Math.round(stream.contribution[0] ?? 0),
  };
}
