'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { emailDelivers, sendEmail } from '@/lib/email';
import { countryName, isCountryCode } from '@/lib/geo/countries';
import { canConvert, moveBlocker, normalizeDomain, resellerFromCandidate, type CandidateStatus } from '@/lib/research/candidates';
import { FIT_FIELDS, fitScore, validateFitWeights, type FitWeights } from '@/lib/research/fit';
import { canAcceptSuggestion, FACTOR_ENUM, FACTORS, validateWeights, weightedScore, type FactorKey, type Weights } from '@/lib/research/ranking';
import { executeRun, ResearchError, startResearchRun } from '@/lib/research/runner';
import { PROFILE_FIELDS, type ProfileField, type RunType } from '@/lib/research/schemas';
import { requirePermission, type CurrentUser } from '@/lib/session';
import { getSetting, setSetting } from '@/lib/settings';

/**
 * Market research actions. Every score, weight, stage and status here is set by the signed-in
 * person; the AI only ever adds unconfirmed evidence and suggestions (lib/research/runner.ts).
 */

type Result<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? 'Invalid input.') : e instanceof Error ? e.message : 'Something went wrong.' });

async function editor() {
  return requirePermission('research.edit');
}

function refresh(code?: string) {
  revalidatePath('/strategy/markets');
  if (code) revalidatePath(`/strategy/markets/${code}`);
}

const log = (u: CurrentUser, action: string, summary: string, entityType: string, entityId?: string, before?: unknown, after?: unknown) =>
  audit({ actorId: u.id, actorLabel: u.email, action, summary, entityType, entityId, before, after });

const score = z.number().min(0, 'Scores are 0 to 10.').max(10, 'Scores are 0 to 10.').nullable();

async function recomputeWeighted(countryIds?: string[]) {
  const { weights } = await getSetting('research');
  const rows = await prisma.marketCountry.findMany({ where: countryIds ? { id: { in: countryIds } } : undefined, select: { id: true, severity: true, easeOfEntry: true, network: true, abilityToPay: true, weightedScore: true } });
  for (const r of rows) {
    const w = weightedScore(r, weights);
    if (w !== r.weightedScore) await prisma.marketCountry.update({ where: { id: r.id }, data: { weightedScore: w } });
  }
}

// ── Weights ──────────────────────────────────────────────────────────────────────────────────────

export async function saveWeights(weights: Weights): Promise<Result> {
  try {
    const u = await editor();
    const w = Object.fromEntries(FACTORS.map((f) => [f, Number(weights[f])])) as Weights;
    const problem = validateWeights(w);
    if (problem) throw new Error(problem);
    const before = await getSetting('research');
    await setSetting('research', { ...before, weights: w }, u.id);
    await recomputeWeighted();
    await log(u, 'research.weights_saved', `Market weights: severity ${w.severity}%, ease of entry ${w.easeOfEntry}%, network ${w.network}%, ability to pay ${w.abilityToPay}%`, 'Setting', 'research', before.weights, w);
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveResearchSettings(input: { fitWeights: FitWeights; maxRunCostZar: number }): Promise<Result> {
  try {
    const u = await editor();
    const fw = Object.fromEntries(FIT_FIELDS.map((f) => [f, Number(input.fitWeights[f])])) as FitWeights;
    const problem = validateFitWeights(fw);
    if (problem) throw new Error(problem);
    const cap = Number(input.maxRunCostZar);
    if (!Number.isFinite(cap) || cap < 5 || cap > 2000) throw new Error('The spend cap per run must be between R5 and R2 000.');
    const before = await getSetting('research');
    await setSetting('research', { ...before, fitWeights: fw, maxRunCostZar: cap }, u.id);
    const cands = await prisma.resellerCandidate.findMany({ select: { id: true, fitSectors: true, fitInstall: true, fitFinance: true, fitNetwork: true } });
    for (const c of cands) await prisma.resellerCandidate.update({ where: { id: c.id }, data: { fitScore: fitScore(c, fw) } });
    await log(u, 'research.settings_saved', 'Updated market research settings (fit weights, spend cap)', 'Setting', 'research', before, { fitWeights: fw, maxRunCostZar: cap });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ── Countries ────────────────────────────────────────────────────────────────────────────────────

export async function addMarketCountry(code: string): Promise<Result<{ code: string }>> {
  try {
    const u = await editor();
    const cc = code.trim().toUpperCase();
    if (!isCountryCode(cc)) throw new Error('Choose a country.');
    if (await prisma.marketCountry.findUnique({ where: { countryCode: cc } })) throw new Error(`${countryName(cc)} is already on the list.`);
    const c = await prisma.marketCountry.create({ data: { countryCode: cc } });
    await log(u, 'research.country_added', `Added ${countryName(cc)} to the market list`, 'MarketCountry', c.id);
    refresh();
    return { ok: true, data: { code: cc } };
  } catch (e) {
    return fail(e);
  }
}

async function countryById(id: string) {
  const c = await prisma.marketCountry.findUnique({ where: { id } });
  if (!c) throw new Error('That country is no longer on the list.');
  return c;
}

/**
 * Set a factor score (a person's number). With `accept`, the person is taking the AI's suggestion:
 * that needs sourced or confirmed evidence, and confirms the evidence behind it.
 */
export async function setFactorScore(countryId: string, factor: FactorKey, value: number | null, opts: { accept?: boolean } = {}): Promise<Result> {
  try {
    const u = await editor();
    if (!FACTORS.includes(factor)) throw new Error('Unknown factor.');
    const v = score.parse(value === null ? null : Math.round(Number(value) * 10) / 10);
    const c = await countryById(countryId);
    const suggestions = { ...((c.suggestions as Record<string, { score: number; runId: string }>) ?? {}) };
    const suggestion = suggestions[factor];
    const evidence = await prisma.marketEvidence.findMany({ where: { countryId, factor: FACTOR_ENUM[factor], candidateId: null } });
    if (opts.accept) {
      if (!suggestion) throw new Error('There is no suggestion to accept.');
      if (!canAcceptSuggestion(evidence)) throw new Error('This suggestion has no sourced evidence. Confirm a source first, or type your own score.');
    }
    const now = new Date();
    // The person has reviewed this factor: its unconfirmed evidence with a source becomes trusted.
    if (v !== null) await prisma.marketEvidence.updateMany({ where: { countryId, factor: FACTOR_ENUM[factor], candidateId: null, confirmedAt: null, sourceUrl: { not: null } }, data: { confirmedAt: now, confirmedById: u.id, confirmedByName: u.name } });
    delete suggestions[factor];
    await prisma.marketCountry.update({ where: { id: countryId }, data: { [factor]: v, suggestions } });
    await recomputeWeighted([countryId]);
    await log(u, 'research.score_set', `${countryName(c.countryCode)}: ${factor} ${c[factor] ?? '—'} → ${v ?? '—'}${opts.accept ? ' (accepted AI suggestion)' : ''}`, 'MarketCountry', countryId, { [factor]: c[factor] }, { [factor]: v });
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function dismissSuggestion(countryId: string, factor: FactorKey): Promise<Result> {
  try {
    await editor();
    const c = await countryById(countryId);
    const suggestions = { ...((c.suggestions as Record<string, unknown>) ?? {}) };
    delete suggestions[factor];
    await prisma.marketCountry.update({ where: { id: countryId }, data: { suggestions: suggestions as object } });
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Accept every pending suggestion that has sourced evidence behind it, across all countries — the
 * same as pressing Accept on each one. Factors with a score already, or with no sourced evidence,
 * are left alone. Returns how many scores were set.
 */
export async function acceptAllSuggestions(): Promise<Result<{ accepted: number; skipped: number; countries: number }>> {
  try {
    const u = await editor();
    const rows = await prisma.marketCountry.findMany({ where: { suggestions: { not: Prisma.DbNull } }, include: { evidence: { where: { candidateId: null }, select: { factor: true, sourceUrl: true, confirmedAt: true } } } });
    let accepted = 0;
    let skipped = 0;
    const touched: string[] = [];
    const now = new Date();
    for (const c of rows) {
      const suggestions = { ...((c.suggestions as Record<string, { score: number }>) ?? {}) };
      const data: Partial<Record<FactorKey, number>> = {};
      for (const f of FACTORS) {
        const s = suggestions[f];
        if (!s || c[f] !== null) continue;
        if (!canAcceptSuggestion(c.evidence.filter((e) => e.factor === FACTOR_ENUM[f]))) {
          skipped++;
          continue;
        }
        data[f] = Math.round(s.score * 10) / 10;
        delete suggestions[f];
      }
      const factors = Object.keys(data) as FactorKey[];
      if (!factors.length) continue;
      await prisma.$transaction([
        prisma.marketEvidence.updateMany({ where: { countryId: c.id, factor: { in: factors.map((f) => FACTOR_ENUM[f]) }, candidateId: null, confirmedAt: null, sourceUrl: { not: null } }, data: { confirmedAt: now, confirmedById: u.id, confirmedByName: u.name } }),
        prisma.marketCountry.update({ where: { id: c.id }, data: { ...data, suggestions } }),
      ]);
      accepted += factors.length;
      touched.push(c.id);
    }
    if (touched.length) await recomputeWeighted(touched);
    await log(u, 'research.suggestions_accepted', `Accepted ${accepted} suggested score${accepted === 1 ? '' : 's'} across ${touched.length} countr${touched.length === 1 ? 'y' : 'ies'}${skipped ? ` (${skipped} without sourced evidence left for review)` : ''}`, 'MarketCountry');
    refresh();
    return { ok: true, data: { accepted, skipped, countries: touched.length } };
  } catch (e) {
    return fail(e);
  }
}

const STAGES = ['CANDIDATE', 'SHORTLISTED', 'PROFILED', 'ACTIVE', 'PARKED'] as const;
export async function updateMarketCountry(countryId: string, patch: { stage?: (typeof STAGES)[number]; shortlisted?: boolean; notes?: string | null; sigfoxStatus?: 'UNKNOWN' | 'NONE' | 'PARTIAL' | 'LIVE'; lorawanStatus?: 'UNKNOWN' | 'NONE' | 'PARTIAL' | 'LIVE'; sigfoxOperator?: string | null; lorawanBand?: string | null }): Promise<Result> {
  try {
    const u = await editor();
    const p = z
      .object({
        stage: z.enum(STAGES).optional(),
        shortlisted: z.boolean().optional(),
        notes: z.string().max(4000).nullable().optional(),
        sigfoxStatus: z.enum(['UNKNOWN', 'NONE', 'PARTIAL', 'LIVE']).optional(),
        lorawanStatus: z.enum(['UNKNOWN', 'NONE', 'PARTIAL', 'LIVE']).optional(),
        sigfoxOperator: z.string().trim().max(120).nullable().optional(),
        lorawanBand: z.string().trim().max(20).nullable().optional(),
      })
      .parse(patch);
    const c = await countryById(countryId);
    const data = { ...p, ...(p.notes !== undefined ? { notes: p.notes?.trim() || null } : {}) };
    await prisma.marketCountry.update({ where: { id: countryId }, data });
    await log(u, 'research.country_updated', `${countryName(c.countryCode)}: ${Object.keys(p).join(', ')} updated`, 'MarketCountry', countryId, Object.fromEntries(Object.keys(p).map((k) => [k, c[k as keyof typeof c]])), p);
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function dismissCoverageAlert(countryId: string): Promise<Result> {
  try {
    const u = await editor();
    const c = await countryById(countryId);
    await prisma.marketCountry.update({ where: { id: countryId }, data: { coverageAlert: null } });
    await log(u, 'research.coverage_alert_dismissed', `${countryName(c.countryCode)}: dismissed “${c.coverageAlert}”`, 'MarketCountry', countryId);
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ── Evidence ─────────────────────────────────────────────────────────────────────────────────────

async function evidenceCountry(id: string) {
  const e = await prisma.marketEvidence.findUnique({ where: { id }, include: { country: { select: { countryCode: true } } } });
  if (!e) throw new Error('That evidence no longer exists.');
  return e;
}

export async function confirmEvidence(id: string): Promise<Result> {
  try {
    const u = await editor();
    const e = await evidenceCountry(id);
    await prisma.marketEvidence.update({ where: { id }, data: { confirmedAt: new Date(), confirmedById: u.id, confirmedByName: u.name } });
    await log(u, 'research.evidence_confirmed', `Confirmed evidence: ${e.claim.slice(0, 120)}`, 'MarketEvidence', id);
    refresh(e.country.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteEvidence(id: string): Promise<Result> {
  try {
    const u = await editor();
    const e = await evidenceCountry(id);
    await prisma.marketEvidence.delete({ where: { id } });
    await log(u, 'research.evidence_removed', `Removed evidence: ${e.claim.slice(0, 120)}`, 'MarketEvidence', id, e);
    refresh(e.country.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const EVIDENCE_FACTORS = ['SEVERITY', 'NETWORK', 'ABILITY_TO_PAY', 'EASE_OF_ENTRY', 'COVERAGE', 'PROFILE'] as const;
/** Evidence a person adds by hand is confirmed by them. */
export async function addEvidence(input: { countryId: string; factor: (typeof EVIDENCE_FACTORS)[number]; profileField?: string | null; candidateId?: string | null; claim: string; sourceUrl?: string | null; value?: number | null; unit?: string | null }): Promise<Result> {
  try {
    const u = await editor();
    const p = z
      .object({
        countryId: z.string(),
        factor: z.enum(EVIDENCE_FACTORS),
        profileField: z.enum(PROFILE_FIELDS).nullable().optional(),
        candidateId: z.string().nullable().optional(),
        claim: z.string().trim().min(3, 'Describe the evidence.').max(600),
        sourceUrl: z.union([z.literal(''), z.string().trim().url('Enter a full web address (https://…).').max(2000)]).nullable().optional(),
        value: z.number().finite().nullable().optional(),
        unit: z.string().trim().max(40).nullable().optional(),
      })
      .parse(input);
    const c = await countryById(p.countryId);
    await prisma.marketEvidence.create({
      data: { countryId: p.countryId, factor: p.factor, profileField: p.profileField ?? null, candidateId: p.candidateId ?? null, claim: p.claim, sourceUrl: p.sourceUrl || null, sourceTitle: null, value: p.value ?? null, unit: p.unit || null, confirmedAt: new Date(), confirmedById: u.id, confirmedByName: u.name },
    });
    await log(u, 'research.evidence_added', `${countryName(c.countryCode)}: added ${p.factor.toLowerCase()} evidence`, 'MarketCountry', c.id);
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ── Profile ──────────────────────────────────────────────────────────────────────────────────────

export async function saveProfileField(countryId: string, field: ProfileField, value: string | null): Promise<Result> {
  try {
    const u = await editor();
    if (!PROFILE_FIELDS.includes(field)) throw new Error('Unknown field.');
    const v = value?.trim() ? value.trim().slice(0, 4000) : null;
    const c = await countryById(countryId);
    const existing = await prisma.marketProfile.findUnique({ where: { countryId } });
    const proposed = { ...((existing?.proposed as Record<string, unknown>) ?? {}) };
    delete proposed[field];
    await prisma.marketProfile.upsert({ where: { countryId }, create: { countryId, [field]: v, proposed: proposed as object, updatedByName: u.name }, update: { [field]: v, proposed: proposed as object, updatedByName: u.name } });
    if (v) await prisma.marketEvidence.updateMany({ where: { countryId, factor: 'PROFILE', profileField: field, candidateId: null, confirmedAt: null, sourceUrl: { not: null } }, data: { confirmedAt: new Date(), confirmedById: u.id, confirmedByName: u.name } });
    await log(u, 'research.profile_saved', `${countryName(c.countryCode)}: profile “${field}” saved`, 'MarketProfile', countryId, existing?.[field] ?? null, v);
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function discardProposedField(countryId: string, field: ProfileField): Promise<Result> {
  try {
    await editor();
    const c = await countryById(countryId);
    const existing = await prisma.marketProfile.findUnique({ where: { countryId } });
    if (!existing) return { ok: true };
    const proposed = { ...((existing.proposed as Record<string, unknown>) ?? {}) };
    delete proposed[field];
    await prisma.marketProfile.update({ where: { countryId }, data: { proposed: proposed as object } });
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ── Research runs ────────────────────────────────────────────────────────────────────────────────

const RUN_TYPES = ['COUNTRY_SCORES', 'COUNTRY_PROFILE', 'COVERAGE_CHECK', 'FIND_RESELLERS', 'CANDIDATE_PROFILE'] as const;
/** Start an AI research run in the background; the page shows its progress. */
export async function startResearch(type: RunType, countryId: string, candidateId?: string): Promise<Result<{ runId: string }>> {
  try {
    const u = await editor();
    if (!RUN_TYPES.includes(type)) throw new Error('Unknown research type.');
    const c = await countryById(countryId);
    if (type === 'FIND_RESELLERS' && !c.shortlisted && c.stage === 'CANDIDATE') throw new Error('Shortlist the country before searching for resellers.');
    if (type === 'CANDIDATE_PROFILE') {
      const k = await prisma.resellerCandidate.findUnique({ where: { id: candidateId ?? '' } });
      if (!k || k.countryId !== countryId) throw new Error('That candidate no longer exists.');
    }
    const runId = await startResearchRun(type, { countryId, candidateId }, { id: u.id, name: u.name });
    await log(u, 'research.run_started', `${countryName(c.countryCode)}: started ${type.toLowerCase().replace(/_/g, ' ')} research`, 'ResearchRun', runId);
    after(() => executeRun(runId));
    refresh(c.countryCode);
    return { ok: true, data: { runId } };
  } catch (e) {
    return fail(e instanceof ResearchError ? e : e);
  }
}

// ── Reseller candidates ──────────────────────────────────────────────────────────────────────────

async function candidateById(id: string) {
  const k = await prisma.resellerCandidate.findUnique({ where: { id }, include: { country: true } });
  if (!k) throw new Error('That candidate no longer exists.');
  return k;
}

const CATEGORIES = ['SECURITY_INTEGRATOR', 'IOT_TELEMETRY', 'SIGFOX_PARTNER', 'LORAWAN_PARTNER', 'UTILITY_CONTRACTOR', 'OTHER'] as const;
const candidateInput = z.object({
  companyName: z.string().trim().min(2, 'Enter the company name.').max(160),
  website: z.union([z.literal(''), z.string().trim().max(300)]).nullable().optional(),
  contactEmail: z.union([z.literal(''), z.string().trim().email('Enter a valid email address.').max(200)]).nullable().optional(),
  category: z.enum(CATEGORIES),
  sectors: z.array(z.string().trim().min(1).max(60)).max(10),
  fitSectors: score,
  fitInstall: score,
  fitFinance: score,
  fitNetwork: score,
  profileSummary: z.string().max(4000).nullable().optional(),
  introEmail: z.string().max(6000).nullable().optional(),
});
export type CandidateInput = z.infer<typeof candidateInput>;

export async function addCandidate(countryId: string, input: { companyName: string; website?: string | null }): Promise<Result> {
  try {
    const u = await editor();
    const c = await countryById(countryId);
    const name = z.string().trim().min(2, 'Enter the company name.').max(160).parse(input.companyName);
    const domain = normalizeDomain(input.website);
    if (domain && (await prisma.resellerCandidate.findFirst({ where: { domain } }))) throw new Error('A candidate with that website is already listed.');
    const k = await prisma.resellerCandidate.create({ data: { countryId, companyName: name, website: input.website?.trim() || null, domain } });
    await log(u, 'research.candidate_added', `${countryName(c.countryCode)}: added candidate ${name}`, 'ResellerCandidate', k.id);
    refresh(c.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveCandidate(id: string, input: CandidateInput): Promise<Result> {
  try {
    const u = await editor();
    const p = candidateInput.parse(input);
    const k = await candidateById(id);
    if (k.status === 'CONVERTED') throw new Error('This candidate is already a reseller; edit the reseller instead.');
    const website = p.website?.trim() || null;
    const domain = normalizeDomain(website);
    if (domain && domain !== k.domain && (await prisma.resellerCandidate.findFirst({ where: { domain, id: { not: id } } }))) throw new Error('Another candidate already has that website.');
    const { fitWeights } = await getSetting('research');
    const data = {
      companyName: p.companyName,
      website,
      domain,
      contactEmail: p.contactEmail || null,
      category: p.category,
      sectors: p.sectors,
      fitSectors: p.fitSectors,
      fitInstall: p.fitInstall,
      fitFinance: p.fitFinance,
      fitNetwork: p.fitNetwork,
      fitScore: fitScore(p, fitWeights),
      profileSummary: p.profileSummary?.trim() || null,
      introEmail: p.introEmail?.trim() || null,
    };
    // Editing an approved email takes it back to Qualified: approval is for the exact text sent.
    const reapprove = k.status === 'APPROVED' && (data.introEmail !== k.introEmail || data.contactEmail !== k.contactEmail);
    await prisma.resellerCandidate.update({ where: { id }, data: { ...data, ...(reapprove ? { status: 'QUALIFIED' } : {}) } });
    await log(u, 'research.candidate_saved', `${k.companyName}: details saved${reapprove ? ' (email changed — approval withdrawn)' : ''}`, 'ResellerCandidate', id);
    refresh(k.country.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setCandidateStatus(id: string, to: Exclude<CandidateStatus, 'CONVERTED'>): Promise<Result> {
  try {
    const u = await editor();
    const k = await candidateById(id);
    const blocker = moveBlocker(k, to);
    if (blocker) throw new Error(blocker);
    await prisma.resellerCandidate.update({ where: { id }, data: { status: to } });
    await log(u, 'research.candidate_status', `${k.companyName}: ${k.status} → ${to}`, 'ResellerCandidate', id, { status: k.status }, { status: to });
    refresh(k.country.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Send the approved intro email. Only a person can do this, and only for an approved candidate. */
export async function sendIntroEmail(id: string): Promise<Result> {
  try {
    const u = await editor();
    const k = await candidateById(id);
    if (k.status !== 'APPROVED') throw new Error('Approve the candidate and its email before sending.');
    if (!k.contactEmail) throw new Error('Add a contact email address first.');
    if (!k.introEmail?.trim()) throw new Error('Write the intro email first.');
    if (k.introSentAt) throw new Error(`Already sent on ${k.introSentAt.toISOString().slice(0, 10)}.`);
    if (!emailDelivers()) throw new Error('Email is not set up on this server (EMAIL_PROVIDER), so nothing can be sent. Copy the email instead.');
    await sendEmail({ to: k.contactEmail, subject: 'Introduction: G Matrix underground cable-theft prevention', text: k.introEmail });
    await prisma.resellerCandidate.update({ where: { id }, data: { introSentAt: new Date() } });
    await log(u, 'research.intro_sent', `${k.companyName}: intro email sent to ${k.contactEmail}`, 'ResellerCandidate', id);
    refresh(k.country.countryCode);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** "Add to resellers": a PROSPECT reseller in the candidate's country, linked back to the candidate. */
export async function convertCandidate(id: string): Promise<Result<{ resellerId: string }>> {
  try {
    const u = await editor();
    const k = await candidateById(id);
    if (!canConvert(k.status)) throw new Error('Qualify the candidate before adding it to resellers.');
    const code = k.country.countryCode;
    const data = resellerFromCandidate(k, { code, name: countryName(code) });
    const reseller = await prisma.$transaction(async (tx) => {
      const r = await tx.reseller.create({ data });
      await tx.resellerCandidate.update({ where: { id }, data: { status: 'CONVERTED', resellerId: r.id } });
      return r;
    });
    await log(u, 'research.candidate_converted', `${k.companyName} added to resellers as a prospect (${countryName(code)})`, 'Reseller', reseller.id);
    refresh(code);
    revalidatePath('/resellers');
    revalidatePath('/strategy/network');
    return { ok: true, data: { resellerId: reseller.id } };
  } catch (e) {
    return fail(e);
  }
}
