import 'server-only';
import { prisma } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { FACTOR_FROM_ENUM, isUnsourced, type FactorKey, type NetworkStatus, type Weights } from './ranking';
import { failStaleRuns } from './runner';
import type { FitWeights } from './fit';

export interface EvidenceView {
  id: string;
  factor: string;
  profileField: string | null;
  candidateId: string | null;
  claim: string;
  value: number | null;
  unit: string | null;
  sourceUrl: string | null;
  sourceTitle: string | null;
  retrievedAt: string;
  confirmedByName: string | null;
  confirmedAt: string | null;
  runId: string | null;
}

export interface Suggestion {
  score: number;
  reasoning: string;
  runId: string;
  at?: string;
}

export interface MarketRow {
  id: string;
  countryCode: string;
  severity: number | null;
  easeOfEntry: number | null;
  network: number | null;
  abilityToPay: number | null;
  sigfoxStatus: NetworkStatus;
  sigfoxOperator: string | null;
  lorawanStatus: NetworkStatus;
  lorawanBand: string | null;
  coverageCheckedAt: string | null;
  coverageAlert: string | null;
  shortlisted: boolean;
  stage: string;
  evidenceCount: number;
  unsourcedCount: number;
  /** Evidence per scored factor, for the one-click evidence sheet. */
  evidence: Partial<Record<FactorKey, EvidenceView[]>>;
  pendingSuggestions: number;
  candidates: number;
}

export interface RunView {
  id: string;
  type: string;
  candidateId: string | null;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  progress: string | null;
  outcome: string | null;
  error: string | null;
  startedBy: string | null;
  startedAt: string;
  finishedAt: string | null;
  costZar: number;
  searches: number;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function evidenceView(e: { id: string; factor: string; profileField: string | null; candidateId: string | null; claim: string; value: number | null; unit: string | null; sourceUrl: string | null; sourceTitle: string | null; retrievedAt: Date; confirmedByName: string | null; confirmedAt: Date | null; runId: string | null }): EvidenceView {
  return { ...e, retrievedAt: e.retrievedAt.toISOString(), confirmedAt: iso(e.confirmedAt) };
}

export function runView(r: { id: string; type: string; candidateId: string | null; status: RunView['status']; progress: string | null; outcome: string | null; error: string | null; startedBy: string | null; startedAt: Date; finishedAt: Date | null; costZar: number; searches: number }): RunView {
  return { id: r.id, type: r.type, candidateId: r.candidateId, status: r.status, progress: r.progress, outcome: r.outcome, error: r.error, startedBy: r.startedBy, startedAt: r.startedAt.toISOString(), finishedAt: iso(r.finishedAt), costZar: r.costZar, searches: r.searches };
}

export async function loadMarkets(): Promise<{ rows: MarketRow[]; weights: Weights; fitWeights: FitWeights; maxRunCostZar: number; runs: RunView[] }> {
  await failStaleRuns();
  const [countries, research, runs] = await Promise.all([
    prisma.marketCountry.findMany({ include: { evidence: { where: { candidateId: null } }, _count: { select: { candidates: true } } }, orderBy: { countryCode: 'asc' } }),
    getSetting('research'),
    prisma.researchRun.findMany({ orderBy: { startedAt: 'desc' }, take: 8 }),
  ]);
  const rows = countries.map((c): MarketRow => {
    const evidence: MarketRow['evidence'] = {};
    for (const e of c.evidence) {
      const k = FACTOR_FROM_ENUM[e.factor];
      if (k) (evidence[k] ??= []).push(evidenceView(e));
    }
    return {
      id: c.id,
      countryCode: c.countryCode,
      severity: c.severity,
      easeOfEntry: c.easeOfEntry,
      network: c.network,
      abilityToPay: c.abilityToPay,
      sigfoxStatus: c.sigfoxStatus,
      sigfoxOperator: c.sigfoxOperator,
      lorawanStatus: c.lorawanStatus,
      lorawanBand: c.lorawanBand,
      coverageCheckedAt: iso(c.coverageCheckedAt),
      coverageAlert: c.coverageAlert,
      shortlisted: c.shortlisted,
      stage: c.stage,
      evidenceCount: c.evidence.length,
      unsourcedCount: c.evidence.filter(isUnsourced).length,
      evidence,
      pendingSuggestions: Object.keys((c.suggestions as object) ?? {}).length,
      candidates: c._count.candidates,
    };
  });
  return { rows, weights: research.weights, fitWeights: research.fitWeights, maxRunCostZar: research.maxRunCostZar, runs: runs.map(runView) };
}

export async function loadMarketCountry(code: string) {
  await failStaleRuns();
  const c = await prisma.marketCountry.findUnique({
    where: { countryCode: code },
    include: {
      evidence: { orderBy: { retrievedAt: 'desc' } },
      profile: true,
      candidates: { orderBy: [{ status: 'asc' }, { fitScore: { sort: 'desc', nulls: 'last' } }, { companyName: 'asc' }], include: { reseller: { select: { id: true } } } },
      runs: { orderBy: { startedAt: 'desc' }, take: 12 },
    },
  });
  if (!c) return null;
  const research = await getSetting('research');
  const evidence = c.evidence.map(evidenceView);
  return {
    country: {
      id: c.id,
      countryCode: c.countryCode,
      severity: c.severity,
      easeOfEntry: c.easeOfEntry,
      network: c.network,
      abilityToPay: c.abilityToPay,
      weightedScore: c.weightedScore,
      suggestions: ((c.suggestions as Record<string, Suggestion> | null) ?? {}) as Partial<Record<FactorKey, Suggestion>>,
      sigfoxStatus: c.sigfoxStatus as NetworkStatus,
      sigfoxOperator: c.sigfoxOperator,
      lorawanStatus: c.lorawanStatus as NetworkStatus,
      lorawanBand: c.lorawanBand,
      coverageCheckedAt: iso(c.coverageCheckedAt),
      coverageAlert: c.coverageAlert,
      shortlisted: c.shortlisted,
      stage: c.stage,
      notes: c.notes,
    },
    evidence,
    profile: c.profile
      ? {
          cableOwners: c.profile.cableOwners,
          targetBuyers: c.profile.targetBuyers,
          typeApproval: c.profile.typeApproval,
          importRules: c.profile.importRules,
          usdPayment: c.profile.usdPayment,
          language: c.profile.language,
          summary: c.profile.summary,
          proposed: ((c.profile.proposed as Record<string, { value: string; runId: string }> | null) ?? {}),
          updatedByName: c.profile.updatedByName,
          updatedAt: c.profile.updatedAt.toISOString(),
        }
      : null,
    candidates: c.candidates.map((k) => ({
      id: k.id,
      companyName: k.companyName,
      website: k.website,
      contactEmail: k.contactEmail,
      category: k.category,
      sectors: k.sectors,
      fitSectors: k.fitSectors,
      fitInstall: k.fitInstall,
      fitFinance: k.fitFinance,
      fitNetwork: k.fitNetwork,
      fitScore: k.fitScore,
      suggestedFit: (k.suggestedFit as Record<string, { score: number; reasoning: string }> | null) ?? {},
      profileSummary: k.profileSummary,
      introEmail: k.introEmail,
      introSentAt: iso(k.introSentAt),
      status: k.status,
      resellerId: k.reseller?.id ?? null,
    })),
    runs: c.runs.map(runView),
    weights: research.weights,
    fitWeights: research.fitWeights,
  };
}

export type CountryData = NonNullable<Awaited<ReturnType<typeof loadMarketCountry>>>;
export type CandidateView = CountryData['candidates'][number];
