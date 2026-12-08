import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { Prisma } from '@prisma/client';
import { costUsd, monthKeyNow, monthSpendZar, recordUsage } from '@/lib/advisor/usage';
import { prisma } from '@/lib/db';
import { countryName } from '@/lib/geo/countries';
import { resellerName } from '@/lib/resellers/access';
import { getSetting } from '@/lib/settings';
import { dedupeCandidates, normalizeDomain } from './candidates';
import { coverageChange, mergeCoverage, type CoverageState } from './coverage';
import { mockReply } from './mock';
import { RESEARCH_SYSTEM, researchPrompt, type PromptContext } from './prompts';
import { FACTOR_FROM_ENUM } from './ranking';
import { canonicalUrl, parseOutput, verifySource, type EvidenceItem, type RunOutput, type RunType } from './schemas';

/**
 * Market research runs: one Claude call with web search per run, tracked by a ResearchRun row (the
 * audit trail). The model gathers evidence and suggestions; this file validates them and saves them
 * as unconfirmed evidence. It never writes a score, weight, rank, stage or candidate status.
 */

export const researchMode = () => (process.env.ADVISOR_MODE === 'mock' ? 'mock' : 'claude');
/** Web searches are billed per search on top of tokens: $10 per 1 000. */
const USD_PER_SEARCH = 0.01;
const MAX_SEARCHES: Record<RunType, number> = { COUNTRY_SCORES: 6, COUNTRY_PROFILE: 6, COVERAGE_CHECK: 4, FIND_RESELLERS: 6, CANDIDATE_PROFILE: 3 };
const MAX_CONTINUATIONS = 3;
/** A run still "running" after this long was interrupted (deploy or restart). */
export const STALE_RUN_MINUTES = 20;

export class ResearchError extends Error {}

interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  searches: number;
}

interface ModelResult {
  text: string;
  seen: Set<string>;
  usage: Usage;
}

export async function startResearchRun(type: RunType, target: { countryId: string; candidateId?: string }, by: { id: string; name: string } | null): Promise<string> {
  const busy = await prisma.researchRun.findFirst({
    where: { type, countryId: target.countryId, candidateId: target.candidateId ?? null, status: 'RUNNING', startedAt: { gt: new Date(Date.now() - STALE_RUN_MINUTES * 60_000) } },
    select: { id: true },
  });
  if (busy) throw new ResearchError('That research is already running.');
  const settings = await getSetting('advisor');
  const run = await prisma.researchRun.create({
    data: { type, countryId: target.countryId, candidateId: target.candidateId ?? null, startedById: by?.id ?? null, startedBy: by?.name ?? 'scheduled job', model: researchMode() === 'mock' ? 'mock' : settings.model, progress: 'Queued' },
  });
  return run.id;
}

/** Mark runs left "running" by a restart as failed, so the page never spins forever. */
export async function failStaleRuns() {
  await prisma.researchRun.updateMany({
    where: { status: 'RUNNING', startedAt: { lt: new Date(Date.now() - STALE_RUN_MINUTES * 60_000) } },
    data: { status: 'FAILED', error: 'Interrupted (the server restarted). Start it again.', finishedAt: new Date() },
  });
}

const progress = (id: string, p: string) => prisma.researchRun.update({ where: { id }, data: { progress: p } });

/** Run one research step to completion. Never throws: failures are recorded on the run. */
export async function executeRun(runId: string): Promise<void> {
  const run = await prisma.researchRun.findUnique({ where: { id: runId }, include: { country: true } });
  if (!run || !run.country) return;
  const type = run.type as RunType;
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, searches: 0 };
  const [advisor, research] = await Promise.all([getSetting('advisor'), getSetting('research')]);
  const model = run.model ?? advisor.model;
  try {
    const ctx = await promptContext(type, run.country.countryCode, run.candidateId);
    if (researchMode() === 'claude') {
      if (!process.env.ANTHROPIC_API_KEY) throw new ResearchError('ANTHROPIC_API_KEY is not set on the server, so research runs are off. An Admin can add it.');
      const spent = (await monthSpendZar()) + (await scheduledSpendZar());
      if (spent >= advisor.monthlyBudgetZar) throw new ResearchError(`This month’s AI budget (R${advisor.monthlyBudgetZar.toLocaleString('en-ZA')}) is used up. An Admin can raise it in Settings → Advisor.`);
    }
    await progress(runId, 'Searching the web…');
    const capZar = research.maxRunCostZar;
    const result = researchMode() === 'mock' ? mockReply(type, ctx) : await callClaude(type, ctx, model, capZar, advisor.usdToZar, usage);
    Object.assign(usage, result.usage);
    await progress(runId, 'Checking the answer…');
    const parsed = parseOutput(type, result.text);
    if (!parsed.ok) {
      console.error(`[research] run ${runId} (${type}) rejected:`, parsed.error, result.text.slice(0, 2000));
      throw new ResearchError(`The AI’s answer was rejected and nothing was saved. ${parsed.error}`);
    }
    await progress(runId, 'Saving evidence…');
    const outcome = await apply(type, parsed.data, { runId, countryId: run.country.id, candidateId: run.candidateId, seen: result.seen });
    await finish(runId, { status: 'SUCCEEDED', outcome }, usage, model, advisor.usdToZar);
  } catch (e) {
    await finish(runId, { status: 'FAILED', error: friendly(e) }, usage, model, advisor.usdToZar);
  }
  if (run.startedById && (usage.input || usage.output)) await recordUsage(run.startedById, model, usage, advisor.usdToZar).catch((e) => console.error('[research] usage', e));
}

function runCostZar(model: string, u: Usage, usdToZar: number) {
  return (costUsd(model, u) + u.searches * USD_PER_SEARCH) * usdToZar;
}

async function finish(runId: string, r: { status: 'SUCCEEDED' | 'FAILED'; outcome?: string; error?: string }, u: Usage, model: string, usdToZar: number) {
  await prisma.researchRun.update({
    where: { id: runId },
    data: { status: r.status, outcome: r.outcome ?? null, error: r.error ?? null, progress: null, finishedAt: new Date(), inputTokens: u.input + u.cacheRead, outputTokens: u.output, searches: u.searches, costZar: model === 'mock' ? 0 : runCostZar(model, u, usdToZar) },
  });
}

/** Spend of scheduled runs (no user, so not in the advisor usage table) this month. */
async function scheduledSpendZar() {
  const month = new Date(`${monthKeyNow()}-01T00:00:00Z`);
  const r = await prisma.researchRun.aggregate({ where: { startedById: null, startedAt: { gte: month } }, _sum: { costZar: true } });
  return r._sum.costZar ?? 0;
}

function friendly(e: unknown): string {
  if (e instanceof ResearchError) return e.message;
  if (e instanceof Anthropic.AuthenticationError) return 'The Claude API key on the server was rejected. An Admin needs to check ANTHROPIC_API_KEY.';
  if (e instanceof Anthropic.RateLimitError) return 'Claude is busy right now. Try again in a minute.';
  if (e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.InternalServerError) return 'Couldn’t reach Claude just now. Nothing was saved — try again shortly.';
  if (e instanceof Anthropic.APIError) return `Claude returned an error (${e.status ?? 'unknown'}). Nothing was saved.`;
  console.error('[research]', e);
  return 'Something went wrong in the research run. Nothing was saved.';
}

async function promptContext(type: RunType, code: string, candidateId: string | null): Promise<PromptContext> {
  const ctx: PromptContext = { countryCode: code, countryName: countryName(code) };
  if (type === 'CANDIDATE_PROFILE') {
    const c = await prisma.resellerCandidate.findUnique({ where: { id: candidateId ?? '' } });
    if (!c) throw new ResearchError('That candidate no longer exists.');
    if (c.status === 'APPROVED' || c.status === 'CONVERTED') throw new ResearchError('This candidate is approved; its profile and email are not redrafted. Move it back to Qualified first.');
    ctx.candidate = { companyName: c.companyName, website: c.website, category: c.category, sectors: c.sectors };
  }
  if (type === 'FIND_RESELLERS') {
    const [cands, resellers] = await Promise.all([
      prisma.resellerCandidate.findMany({ where: { country: { countryCode: code } }, select: { companyName: true } }),
      prisma.reseller.findMany({ where: { country: code }, select: { registeredName: true, tradingName: true } }),
    ]);
    ctx.known = [...cands.map((c) => c.companyName), ...resellers.map(resellerName)];
  }
  return ctx;
}

async function callClaude(type: RunType, ctx: PromptContext, model: string, capZar: number, usdToZar: number, usage: Usage): Promise<ModelResult> {
  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: researchPrompt(type, ctx) }];
  const seen = new Set<string>();
  const texts: string[] = [];
  for (let step = 0; step <= MAX_CONTINUATIONS; step++) {
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 16000,
      system: RESEARCH_SYSTEM,
      messages,
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: MAX_SEARCHES[type] }],
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming);
    const msg = await stream.finalMessage();
    const u = msg.usage as Anthropic.Beta.BetaUsage & { server_tool_use?: { web_search_requests?: number } | null };
    usage.input += (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    usage.output += u.output_tokens ?? 0;
    usage.cacheRead += u.cache_read_input_tokens ?? 0;
    usage.searches += u.server_tool_use?.web_search_requests ?? 0;
    collect(msg.content, seen, texts);
    if (msg.stop_reason === 'refusal') throw new ResearchError('Claude declined this research request. Nothing was saved.');
    if (msg.stop_reason !== 'pause_turn') break;
    if (runCostZar(model, usage, usdToZar) >= capZar) throw new ResearchError(`Stopped at the spend cap for one run (R${capZar}). Nothing was saved. An Admin can raise the cap.`);
    // Long searches pause; send the turn back as-is to let it continue.
    messages.push({ role: 'assistant', content: msg.content as unknown as Anthropic.Beta.BetaContentBlockParam[] });
  }
  return { text: texts.join('\n'), seen, usage };
}

/** The URLs the web search actually returned (and cited), and the text of the reply. */
function collect(content: Anthropic.Beta.BetaContentBlock[], seen: Set<string>, texts: string[]) {
  for (const b of content as unknown as { type: string; content?: unknown; text?: string; citations?: { url?: string }[] | null }[]) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content as { url?: string }[]) if (r.url) seen.add(canonicalUrl(r.url));
    if (b.type === 'text') {
      if (b.text) texts.push(b.text);
      for (const c of b.citations ?? []) if (c.url) seen.add(canonicalUrl(c.url));
    }
  }
}

interface ApplyCtx {
  runId: string;
  countryId: string;
  candidateId: string | null;
  seen: Set<string>;
}

type EvidenceFactor = 'SEVERITY' | 'NETWORK' | 'ABILITY_TO_PAY' | 'EASE_OF_ENTRY' | 'COVERAGE' | 'PROFILE';

function evidenceRows(items: EvidenceItem[], factor: EvidenceFactor, a: ApplyCtx, extra: { profileField?: string; candidateId?: string } = {}) {
  return items
    .map((e) => verifySource(e, a.seen))
    .map((e) => ({ countryId: a.countryId, factor, claim: e.claim, value: e.value ?? null, unit: e.unit ?? null, sourceUrl: e.sourceUrl, sourceTitle: e.sourceTitle ?? null, runId: a.runId, ...extra }));
}

function sourceNote(rows: { sourceUrl: string | null }[]) {
  const unsourced = rows.filter((r) => !r.sourceUrl).length;
  return `${rows.length} evidence item${rows.length === 1 ? '' : 's'}${unsourced ? ` (${unsourced} unsourced)` : ''}`;
}

async function apply(type: RunType, data: RunOutput<RunType>, a: ApplyCtx): Promise<string> {
  switch (type) {
    case 'COUNTRY_SCORES': {
      const d = data as RunOutput<'COUNTRY_SCORES'>;
      const country = await prisma.marketCountry.findUniqueOrThrow({ where: { id: a.countryId } });
      const suggestions: Prisma.JsonObject = { ...((country.suggestions as Prisma.JsonObject) ?? {}) };
      const rows = d.factors.flatMap((f) => evidenceRows(f.evidence, f.factor, a));
      for (const f of d.factors) suggestions[FACTOR_FROM_ENUM[f.factor]!] = { score: Math.round(f.suggestedScore * 10) / 10, reasoning: f.reasoning, runId: a.runId, at: new Date().toISOString() };
      await prisma.$transaction([prisma.marketEvidence.createMany({ data: rows }), prisma.marketCountry.update({ where: { id: a.countryId }, data: { suggestions } })]);
      return `Suggested scores for ${d.factors.length} factor${d.factors.length === 1 ? '' : 's'}, with ${sourceNote(rows)}. Review and accept them on the country page.`;
    }
    case 'COUNTRY_PROFILE': {
      const d = data as RunOutput<'COUNTRY_PROFILE'>;
      const existing = await prisma.marketProfile.findUnique({ where: { countryId: a.countryId } });
      const proposed: Prisma.JsonObject = { ...((existing?.proposed as Prisma.JsonObject) ?? {}) };
      const rows = [];
      for (const [field, v] of Object.entries(d.fields)) {
        if (!v) continue;
        proposed[field] = { value: v.value, runId: a.runId };
        rows.push(...evidenceRows(v.evidence, 'PROFILE', a, { profileField: field }));
      }
      await prisma.$transaction([
        prisma.marketEvidence.createMany({ data: rows }),
        prisma.marketProfile.upsert({ where: { countryId: a.countryId }, create: { countryId: a.countryId, proposed }, update: { proposed } }),
      ]);
      const n = Object.values(d.fields).filter(Boolean).length;
      return `Proposed ${n} profile field${n === 1 ? '' : 's'} with ${sourceNote(rows)}. Review and save them field by field.`;
    }
    case 'COVERAGE_CHECK': {
      const d = data as RunOutput<'COVERAGE_CHECK'>;
      const c = await prisma.marketCountry.findUniqueOrThrow({ where: { id: a.countryId } });
      const before: CoverageState = { sigfoxStatus: c.sigfoxStatus, sigfoxOperator: c.sigfoxOperator, lorawanStatus: c.lorawanStatus, lorawanBand: c.lorawanBand };
      const after = mergeCoverage(before, { sigfoxStatus: d.sigfox.status, sigfoxOperator: d.sigfox.operator, lorawanStatus: d.lorawan.status, lorawanBand: d.lorawan.band });
      const change = coverageChange(before, after);
      const rows = [...evidenceRows(d.sigfox.evidence, 'COVERAGE', a), ...evidenceRows(d.lorawan.evidence, 'COVERAGE', a)];
      const today = new Date().toISOString().slice(0, 10);
      await prisma.$transaction([
        prisma.marketEvidence.createMany({ data: rows }),
        // Coverage is a flag the check may update; the stage is never changed here.
        prisma.marketCountry.update({ where: { id: a.countryId }, data: { ...after, coverageCheckedAt: new Date(), ...(change ? { coverageAlert: `${change} (found ${today})` } : {}) } }),
      ]);
      return change ? `Coverage changed: ${change}.` : `Coverage checked: Sigfox ${after.sigfoxStatus.toLowerCase()}${after.sigfoxOperator ? ` (${after.sigfoxOperator})` : ''}, LoRaWAN ${after.lorawanStatus.toLowerCase()}${after.lorawanBand ? ` (${after.lorawanBand})` : ''}. ${sourceNote(rows)}.`;
    }
    case 'FIND_RESELLERS': {
      const d = data as RunOutput<'FIND_RESELLERS'>;
      const code = (await prisma.marketCountry.findUniqueOrThrow({ where: { id: a.countryId } })).countryCode;
      const [cands, resellers] = await Promise.all([
        prisma.resellerCandidate.findMany({ select: { domain: true, companyName: true, countryId: true } }),
        prisma.reseller.findMany({ select: { website: true, registeredName: true, tradingName: true, country: true } }),
      ]);
      const domains = [...cands.map((c) => c.domain), ...resellers.map((r) => normalizeDomain(r.website))].filter((x): x is string => !!x);
      const names = [...cands.filter((c) => c.countryId === a.countryId).map((c) => c.companyName), ...resellers.filter((r) => r.country === code || !r.country).map(resellerName)];
      const { fresh, duplicates } = dedupeCandidates(d.candidates, { domains, names });
      for (const f of fresh) {
        const cand = await prisma.resellerCandidate.create({ data: { countryId: a.countryId, companyName: f.companyName, website: f.website, domain: f.domain, category: f.category, sectors: f.sectors } });
        const rows = evidenceRows(f.evidence, 'PROFILE', a, { candidateId: cand.id });
        if (rows.length) await prisma.marketEvidence.createMany({ data: rows });
      }
      return `Found ${fresh.length} new candidate${fresh.length === 1 ? '' : 's'}${duplicates.length ? ` (${duplicates.length} already known, skipped)` : ''}.`;
    }
    case 'CANDIDATE_PROFILE': {
      const d = data as RunOutput<'CANDIDATE_PROFILE'>;
      const c = await prisma.resellerCandidate.findUniqueOrThrow({ where: { id: a.candidateId ?? '' } });
      if (c.status === 'APPROVED' || c.status === 'CONVERTED') throw new ResearchError('The candidate was approved while the research ran; nothing was overwritten.');
      const rows = evidenceRows(d.evidence, 'PROFILE', a, { candidateId: c.id });
      await prisma.$transaction([
        prisma.marketEvidence.createMany({ data: rows }),
        prisma.resellerCandidate.update({ where: { id: c.id }, data: { profileSummary: d.summary, introEmail: d.introEmail, suggestedFit: d.suggestedFit, contactEmail: c.contactEmail ?? d.contactEmail } }),
      ]);
      return `Drafted a profile and intro email, with suggested fit scores and ${sourceNote(rows)}. Edit and approve before sending.`;
    }
  }
}
