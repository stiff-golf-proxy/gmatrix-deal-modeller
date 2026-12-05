import 'server-only';
import { z } from 'zod';
import { addScenario, cloneDeal, createDeal, saveScenario, selectScenario, updateDealStage } from '@/app/actions/deals';
import { quickAddOpportunity, updatePipelineDetails } from '@/app/actions/pipeline';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { channelScenarioDefaults, loadCatalogue } from '@/lib/deals/catalogue';
import { canEditDeal, canViewDeal, loadDeal, scenarioToDraft } from '@/lib/deals/repo';
import { newScenarioDraft, toEngineInput, type ScenarioDraft } from '@/lib/deals/scenario';
import { runScenario, type ScenarioResult } from '@/lib/engine';
import { formatPercent, formatRand } from '@/lib/format';
import { coverageImpact, loadCoverage } from '@/lib/insights/data';
import { loadPipeline } from '@/lib/insights/pipeline';
import { loadResellerPerformance } from '@/lib/insights/resellers';
import { resellerName, resellerScope } from '@/lib/resellers/access';
import type { CurrentUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { STAGE_LABEL } from '@/lib/stages';
import { applyScenarioPatch, changedAreas, scenarioPatchSchema, type ScenarioPatch } from './patch';
import { summariseResult } from './summary';
import type { AdvisorEvent, Card } from './types';

export interface ToolCtx {
  user: CurrentUser;
  conversationId: string;
  turnId: string;
  customerMode: boolean;
  openDealId: string | null;
  emit: (e: AdvisorEvent) => void;
  /** Latest results card per edited scenario; shown once after a batch of edits, not after every step. */
  scenarioCards: Map<string, Card>;
}

/** What a tool hands back to the model. Errors are plain sentences the model can relay. */
export type ToolResult = { ok: true; [k: string]: unknown } | { ok: false; error: string };

export interface AdvisorTool {
  name: string;
  description: string;
  schema: z.ZodType;
  /** read: no changes. change: edits a draft (undoable). confirm: waits for the user's yes. */
  kind: 'read' | 'change' | 'confirm' | 'navigate';
  run: (input: never, ctx: ToolCtx) => Promise<ToolResult>;
}

const tool = <S extends z.ZodType>(t: { name: string; description: string; schema: S; kind: AdvisorTool['kind']; run: (input: z.infer<S>, ctx: ToolCtx) => Promise<ToolResult> }): AdvisorTool => t as unknown as AdvisorTool;
const fail = (error: string): ToolResult => ({ ok: false, error });
const R = (n: number) => formatRand(n);

// ───────────── helpers ─────────────

async function dealFor(ctx: ToolCtx, dealId?: string | null) {
  const id = dealId || ctx.openDealId;
  if (!id) return { error: 'No deal is open. Ask which deal, or search for it.' } as const;
  const deal = await loadDeal(id);
  if (!deal || !canViewDeal(ctx.user, deal)) return { error: 'That deal doesn’t exist or you can’t see it.' } as const;
  return { deal } as const;
}
type LoadedDeal = NonNullable<Awaited<ReturnType<typeof loadDeal>>>;

const scenarioOf = (deal: LoadedDeal, scenarioId?: string | null) => (scenarioId ? deal.scenarios.find((s) => s.id === scenarioId) : (deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0])) ?? null;
const catalogueFor = (deal: { channel: string; resellerId: string | null }) => loadCatalogue({ resellerId: deal.channel === 'RESELLER' ? deal.resellerId : null, activeOnly: true }).then((c) => c.catalogue);
const partyName = (deal: LoadedDeal) => deal.customer?.companyName ?? (deal.reseller ? resellerName(deal.reseller) : 'No customer');

function safeRun(d: ScenarioDraft): ScenarioResult | null {
  try {
    return d.lines.length ? runScenario(toEngineInput(d)) : null;
  } catch {
    return null;
  }
}

function lockedReason(ctx: ToolCtx, deal: LoadedDeal): string | null {
  if (canEditDeal(ctx.user, deal)) return null;
  if (!deal.isCurrentVersion) return 'That is an archived version and can’t be changed.';
  if (['AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH', 'SIGNED', 'LOST', 'LAPSED'].includes(deal.stage)) return `The deal is ${STAGE_LABEL[deal.stage].toLowerCase()}, so it’s locked. ${deal.stage === 'AWAITING_APPROVAL' || deal.stage === 'APPROVED' ? 'The owner can withdraw the approval request first, or clone it.' : 'Clone it to work on a new version.'}`;
  return `Only the owner (${deal.owner.name}), Admin or Management can change this deal.`;
}

function scenarioCard(title: string, r: ScenarioResult, ctx: ToolCtx, approval?: { required: boolean; reasons: string[] }): Card {
  const figures = ctx.customerMode
    ? [
        { label: 'Contract value', value: R(r.tcv) },
        { label: 'Monthly', value: R(r.mrr) },
        { label: 'Hardware', value: R(r.revenue.hardware) },
      ]
    : [
        { label: 'Gross margin', value: formatPercent(r.grossMargin.total, 1) },
        { label: 'Gross profit', value: R(r.grossProfit.total) },
        { label: 'MRR', value: R(r.mrr) },
        { label: 'Peak cash need', value: R(r.peakCashRequirement) },
        { label: 'Payback', value: r.paybackMonth === null ? 'Not within term' : r.paybackMonth === 0 ? 'Immediate' : `Month ${r.paybackMonth}` },
        { label: 'Contract value', value: R(r.tcv) },
      ];
  return { kind: 'scenario', title, subtitle: `${r.type === 'SALE' ? 'Sale' : r.type === 'RENTAL' ? 'Rental' : 'Custom'} · ${r.units} units · ${r.termMonths} months`, figures, approval: ctx.customerMode || !approval ? undefined : { ok: !approval.required, reasons: approval.reasons } };
}

async function record(ctx: ToolCtx, a: { tool: string; input: unknown; summary: string; dealId: string | null; undo: unknown; lines: string[] }) {
  const row = await prisma.advisorAction.create({ data: { conversationId: ctx.conversationId, userId: ctx.user.id, turnId: ctx.turnId, tool: a.tool, input: a.input as object, summary: a.summary, dealId: a.dealId, undo: a.undo === null ? undefined : (a.undo as object), status: 'applied' } });
  ctx.emit({ type: 'card', card: { kind: 'change', actionId: row.id, dealId: a.dealId, title: a.summary, lines: a.lines, undoable: a.undo !== null } });
  return row.id;
}

/** Edit a scenario through the same save path as the Deal Builder; records the before-state for Undo. */
async function patchScenario(ctx: ToolCtx, toolName: string, input: { dealId?: string; scenarioId?: string }, patch: ScenarioPatch): Promise<ToolResult> {
  const got = await dealFor(ctx, input.dealId);
  if ('error' in got) return fail(got.error!);
  const deal = got.deal;
  const locked = lockedReason(ctx, deal);
  if (locked) return fail(locked);
  const s = scenarioOf(deal, input.scenarioId);
  if (!s) return fail('This deal has no scenarios yet. Use add_scenario first.');
  const before = scenarioToDraft(s);
  let applied: ReturnType<typeof applyScenarioPatch>;
  try {
    applied = applyScenarioPatch(before, patch, await catalogueFor(deal));
  } catch (e) {
    return fail((e as Error).message);
  }
  if (!applied.changes.length) return { ok: true, note: 'Nothing changed — the scenario already has those values.' };
  const saved = await saveScenario(deal.id, applied.draft);
  if (!saved.ok) return fail(saved.error);
  const rules = await getSetting('approvalRules');
  const r = safeRun(applied.draft);
  const summary = r ? summariseResult(r, { rules, customerMode: ctx.customerMode }) : null;
  await record(ctx, { tool: toolName, input: { ...input, patch }, summary: `${applied.draft.name}: ${applied.changes.length} change${applied.changes.length === 1 ? '' : 's'}`, dealId: deal.id, undo: { kind: 'scenario', dealId: deal.id, before }, lines: applied.changes });
  ctx.emit({ type: 'changed', dealId: deal.id, areas: changedAreas(patch) });
  if (r && summary) ctx.scenarioCards.set(s.id, scenarioCard(applied.draft.name, r, ctx, 'approval' in summary && summary.approval ? { required: summary.approval.needsManagementApproval, reasons: summary.approval.reasons } : undefined));
  return { ok: true, scenarioId: s.id, changes: applied.changes, startedNewVersion: saved.data?.versioned ? saved.data.version : undefined, results: summary };
}

const dealRef = z.object({ dealId: z.string().optional().describe('Deal id. Omit for the deal open on screen.'), scenarioId: z.string().optional().describe('Scenario id. Omit for the selected (★) scenario.') });

const SCREENS = {
  overview: '/',
  portfolio: '/?view=portfolio',
  pipeline: '/pipeline',
  deals: '/deals',
  approvals: '/approvals',
  resellers: '/resellers',
  reseller_league: '/resellers?view=league',
  customers: '/customers',
  products: '/products',
  settings: '/settings',
  import_document: '/deals/import',
} as const;

// ───────────── the toolset (brief §11.5) ─────────────

export const TOOLS: AdvisorTool[] = [
  tool({
    name: 'get_deal',
    kind: 'read',
    description: 'Read a deal: party, stage, owner, every scenario with its inputs and engine results, and whether it is within approval limits. Use before advising on or changing a deal.',
    schema: z.object({ dealId: z.string().optional().describe('Omit for the deal open on screen.') }),
    run: async ({ dealId }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      const d = got.deal;
      const rules = await getSetting('approvalRules');
      return {
        ok: true,
        deal: { id: d.id, reference: d.reference, title: d.title, soldTo: partyName(d), channel: d.channel, endUser: d.endUserReference, stage: STAGE_LABEL[d.stage], owner: d.owner.name, version: d.version, editable: canEditDeal(ctx.user, d), lockedReason: lockedReason(ctx, d), expectedClose: d.expectedCloseDate?.toISOString().slice(0, 10) ?? null, estimates: d.scenarios.length ? undefined : { units: d.estUnits, hardware: d.estHardwareValue && Number(d.estHardwareValue), mrr: d.estMrr && Number(d.estMrr) } },
        scenarios: d.scenarios.map((s) => {
          const draft = scenarioToDraft(s);
          const r = safeRun(draft);
          return {
            id: s.id,
            name: s.name,
            selected: s.selected,
            inputs: {
              type: draft.type,
              termMonths: draft.termMonths,
              lines: draft.lines.map((l) => ({ product: l.description, productId: l.productId, quantity: l.quantity, unitSalePrice: l.unitSalePrice, monthlyFee: l.monthlyFee, rolloutTiming: draft.rollout.enabled ? l.timing : undefined, ...(ctx.customerMode ? {} : { unitCost: l.unitCost }) })),
              installationFee: draft.installationFee,
              escalationPct: draft.escalationPct,
              platformFeeAnnual: draft.platformFeeAnnual,
              resellerServiceFeesOnSale: draft.saleServiceFees || undefined,
              ...(ctx.customerMode ? {} : { funding: draft.fundingType === 'FUNDER' ? { type: 'FUNDER', ...draft.funder } : { type: 'OWN_CASH' }, additionalCosts: draft.additionalCosts, discountRatePct: draft.discountRatePct }),
              custom: draft.type === 'CUSTOM' ? draft.custom : undefined,
              services: draft.services.length ? draft.services.map((x) => ({ description: x.description, kind: x.kind, period: x.kind === 'RECURRING' ? x.period : undefined, quantity: x.quantity, unitPrice: x.unitPrice, quotedLater: x.tbc || undefined, rolloutTiming: draft.rollout.enabled ? x.timing : undefined, ...(ctx.customerMode ? {} : { unitCost: x.unitCost }) })) : undefined,
              sizing: draft.worksheet.drivers.length ? draft.worksheet.drivers.map((x) => ({ label: x.label, value: x.value })) : undefined,
              rollout: draft.rollout.enabled ? { activationLagMonths: draft.rollout.activationLagMonths, waves: draft.rollout.waves } : undefined,
              subscription: draft.type === 'RENTAL' && draft.subscription.enabled ? { label: draft.subscription.label, quantity: draft.subscription.quantity, monthlyRate: draft.subscription.monthlyRate, rolloutTiming: draft.rollout.enabled ? draft.subscription.timing : undefined } : undefined,
              ...(ctx.customerMode ? {} : { pricingBasis: { fxRate: draft.worksheet.fxRate, landedFactor: draft.worksheet.landedFactor, targetMarginPct: draft.worksheet.targetMarginPct } }),
            },
            results: r ? summariseResult(r, { rules, customerMode: ctx.customerMode }) : 'Incomplete — add a product.',
          };
        }),
      };
    },
  }),
  tool({
    name: 'search_deals',
    kind: 'read',
    description: 'Find deals the user can see by customer, reseller, reference or title, optionally by stage. Returns ids to use with other tools.',
    schema: z.object({ query: z.string().max(100).optional(), stage: z.enum(['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH', 'SIGNED', 'LOST', 'LAPSED']).optional() }),
    run: async ({ query, stage }, ctx) => {
      const q = query?.trim();
      const rows = await prisma.deal.findMany({
        where: {
          isCurrentVersion: true,
          ...(can(ctx.user.role, 'deals.viewAll') ? {} : { ownerId: ctx.user.id }),
          ...(stage ? { stage } : {}),
          ...(q ? { OR: [{ reference: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }, { customer: { companyName: { contains: q, mode: 'insensitive' } } }, { reseller: { registeredName: { contains: q, mode: 'insensitive' } } }, { reseller: { tradingName: { contains: q, mode: 'insensitive' } } }, { endUserReference: { contains: q, mode: 'insensitive' } }] } : {}),
        },
        include: { customer: { select: { companyName: true } }, reseller: { select: { registeredName: true, tradingName: true } }, owner: { select: { name: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 15,
      });
      return { ok: true, deals: rows.map((d) => ({ id: d.id, reference: d.reference, title: d.title, soldTo: d.customer?.companyName ?? (d.reseller ? resellerName(d.reseller) : null), stage: STAGE_LABEL[d.stage], owner: d.owner.name, updated: d.updatedAt.toISOString().slice(0, 10) })) };
    },
  }),
  tool({
    name: 'list_products',
    kind: 'read',
    description: 'The product catalogue with list prices (and unit costs unless in Customer mode).',
    schema: z.object({}),
    run: async (_i, ctx) => {
      const ps = await prisma.product.findMany({ where: { active: true }, orderBy: { name: 'asc' } });
      return { ok: true, products: ps.map((p) => ({ id: p.id, sku: p.sku, name: p.name, description: p.description, salePrice: Number(p.defaultSalePrice), monthlyFee: Number(p.defaultMonthlyFee), platformFeePerYear: Number(p.defaultPlatformFee), ...(ctx.customerMode ? {} : { unitCost: Number(p.unitCost) }) })) };
    },
  }),
  tool({
    name: 'list_customers',
    kind: 'read',
    description: 'Look up customers and the resellers the user can sell through, by name.',
    schema: z.object({ query: z.string().max(100).optional() }),
    run: async ({ query }, ctx) => {
      const q = query?.trim();
      const [cs, rs] = await Promise.all([
        prisma.customer.findMany({ where: q ? { companyName: { contains: q, mode: 'insensitive' } } : {}, take: 20, orderBy: { companyName: 'asc' } }),
        prisma.reseller.findMany({ where: { ...resellerScope(ctx.user), ...(q ? { OR: [{ registeredName: { contains: q, mode: 'insensitive' } }, { tradingName: { contains: q, mode: 'insensitive' } }] } : {}) }, take: 20 }),
      ]);
      return { ok: true, customers: cs.map((c) => ({ id: c.id, name: c.companyName })), resellers: rs.map((r) => ({ id: r.id, name: resellerName(r), status: r.status })) };
    },
  }),
  tool({
    name: 'run_scenario',
    kind: 'read',
    description: 'What-if: apply changes to a deal’s scenario and run it through the calculation engine WITHOUT saving. Use this for every figure you quote about a possible structure — never calculate yourself. With no dealId, starts from an empty rental and needs product lines.',
    schema: dealRef.extend({ patch: scenarioPatchSchema, label: z.string().max(60).optional() }),
    run: async ({ dealId, scenarioId, patch, label }, ctx) => {
      let base: ScenarioDraft;
      let catalogue;
      if (dealId || ctx.openDealId) {
        const got = await dealFor(ctx, dealId);
        if ('error' in got) return fail(got.error!);
        const s = scenarioOf(got.deal, scenarioId);
        catalogue = await catalogueFor(got.deal);
        base = s ? scenarioToDraft(s) : newScenarioDraft('whatif', 'RENTAL', await getSetting('assumptions'), channelScenarioDefaults(got.deal.channel));
      } else {
        catalogue = (await loadCatalogue({ activeOnly: true })).catalogue;
        base = newScenarioDraft('whatif', 'RENTAL', await getSetting('assumptions'));
      }
      try {
        const { draft, changes } = applyScenarioPatch(base, patch, catalogue);
        const r = safeRun(draft);
        if (!r) return fail('These inputs can’t be calculated yet — the scenario needs at least one product with a quantity.');
        const rules = await getSetting('approvalRules');
        const s = summariseResult(r, { rules, customerMode: ctx.customerMode });
        ctx.emit({ type: 'card', card: scenarioCard(label ?? `What-if: ${draft.name}`, r, ctx, 'approval' in s && s.approval ? { required: s.approval.needsManagementApproval, reasons: s.approval.reasons } : undefined) });
        return { ok: true, saved: false, changesFromBase: changes, results: s };
      } catch (e) {
        return fail((e as Error).message);
      }
    },
  }),
  tool({
    name: 'compare_scenarios',
    kind: 'read',
    description: 'Compare a deal’s saved scenarios, and/or what-if variants of its selected scenario (e.g. terms of 12, 24 and 36 months), side by side from the engine. Shows a comparison card.',
    schema: z.object({ dealId: z.string().optional(), variants: z.array(z.object({ label: z.string().max(40), patch: scenarioPatchSchema })).max(5).optional().describe('What-if variants of the selected scenario. Omit to compare the saved scenarios.') }),
    run: async ({ dealId, variants }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      const deal = got.deal;
      const catalogue = await catalogueFor(deal);
      const sel = scenarioOf(deal);
      let items: { label: string; draft: ScenarioDraft }[];
      if (variants?.length) {
        if (!sel) return fail('The deal has no scenario to vary.');
        const base = scenarioToDraft(sel);
        items = variants.map((v) => ({ label: v.label, draft: applyScenarioPatch(base, v.patch, catalogue).draft }));
      } else items = deal.scenarios.map((s) => ({ label: s.name, draft: scenarioToDraft(s) }));
      const rules = await getSetting('approvalRules');
      const results = items.map((i) => ({ label: i.label, r: safeRun(i.draft) }));
      const rows: { label: string; get: (r: ScenarioResult) => string; internal?: boolean }[] = [
        { label: 'Contract value', get: (r) => R(r.tcv) },
        { label: 'MRR', get: (r) => R(r.mrr) },
        { label: 'Hardware revenue', get: (r) => R(r.revenue.hardware) },
        { label: 'Annuity revenue', get: (r) => R(r.revenue.annuity) },
        { label: 'Gross margin', get: (r) => formatPercent(r.grossMargin.total, 1), internal: true },
        { label: 'Gross profit', get: (r) => R(r.grossProfit.total), internal: true },
        { label: 'Peak cash need', get: (r) => R(r.peakCashRequirement), internal: true },
        { label: 'Payback', get: (r) => (r.paybackMonth === null ? 'Not in term' : r.paybackMonth === 0 ? 'Immediate' : `Month ${r.paybackMonth}`), internal: true },
        { label: 'NPV', get: (r) => R(r.npv), internal: true },
      ];
      const visible = rows.filter((x) => !(x.internal && ctx.customerMode));
      ctx.emit({ type: 'card', card: { kind: 'compare', title: `${deal.reference} — ${variants?.length ? 'what-if comparison' : 'scenarios'}`, columns: results.map((x) => x.label), rows: visible.map((row) => ({ label: row.label, values: results.map((x) => (x.r ? row.get(x.r) : 'n/a')) })) } });
      return { ok: true, saved: false, comparison: results.map((x) => ({ label: x.label, results: x.r ? summariseResult(x.r, { rules, customerMode: ctx.customerMode }) : 'cannot be calculated' })) };
    },
  }),
  tool({
    name: 'get_overhead_coverage',
    kind: 'read',
    description: 'Company Overhead Coverage: monthly overheads, how much recurring contribution covers today, and the projection. Pass dealId to see what signing that deal’s scenario would do to coverage.',
    schema: dealRef,
    run: async ({ dealId, scenarioId }, ctx) => {
      const cov = await loadCoverage();
      const cur = cov.result.current;
      const base = { overheadsMonthly: Math.round(cur.overheads), contractedMonthly: Math.round(cur.contracted), coverageToday: cur.ratio, gapMonthly: Math.round(cov.result.gap), weightedPipelineMonthly: Math.round(cur.weightedPipeline), target: cov.target, onTrack: cov.result.onTrack };
      if (!dealId && !ctx.openDealId) return { ok: true, coverage: base };
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return { ok: true, coverage: base };
      const s = scenarioOf(got.deal, scenarioId);
      const r = s ? safeRun(scenarioToDraft(s)) : null;
      if (!s || !r) return { ok: true, coverage: base, impact: 'The deal has no calculable scenario.' };
      const impact = await coverageImpact({ id: got.deal.id, result: r, structure: s.type, closeDate: got.deal.expectedCloseDate });
      ctx.emit({ type: 'card', card: { kind: 'coverage', title: `${got.deal.reference}: if it signs`, from: impact.coverageThatMonthWithout, to: impact.coverageThatMonthWith, detail: `Adds ${R(impact.monthlyContributionAdded)} a month towards ${R(impact.overheadsMonthly)} of overheads, from ${impact.fromMonth}.` } });
      return { ok: true, coverage: base, impactIfSigned: impact };
    },
  }),
  tool({
    name: 'get_approval_rules',
    kind: 'read',
    description: 'The approval limits. A deal outside any limit needs Admin or Management approval — explain the route, never a way around it.',
    schema: z.object({}),
    run: async () => ({ ok: true, rules: await getSetting('approvalRules'), whoApproves: 'Management. Nobody approves their own deal.' }),
  }),
  tool({
    name: 'get_pipeline',
    kind: 'read',
    description: 'Open opportunities the user can see, with stage, close date, probability, values and hygiene flags, plus totals and coverage today vs projected.',
    schema: z.object({}),
    run: async (_i, ctx) => {
      const p = await loadPipeline(ctx.user);
      return {
        ok: true,
        totals: { open: p.rows.length, value: Math.round(p.total.value), weightedValue: Math.round(p.weighted.value), weightedMrr: Math.round(p.weighted.mrr), annuitySharePct: p.annuityShare === null ? null : Math.round(p.annuityShare * 100), coverageNow: p.coverageNow, coverageIfPipelineCloses: p.coverageProjected },
        deals: p.rows.slice(0, 40).map((r) => ({ id: r.id, reference: r.reference, soldTo: r.customer, stage: r.stageLabel, closeDate: r.closeDate?.slice(0, 10) ?? null, probabilityPct: Math.round(r.probability * 100), mrr: Math.round(r.mrr), value: Math.round(r.tcv), modelled: r.modelled, flags: [r.stalled && 'stalled', r.overdue && 'next action overdue', r.closePast && 'close date passed'].filter(Boolean) })),
      };
    },
  }),
  tool({
    name: 'get_reseller_performance',
    kind: 'read',
    description: 'Reseller league table (bookings basis): revenue, GP and margin split hardware/annuity, annuity share, MRR in force, win rate, coverage share and flags, for a period.',
    schema: z.object({ period: z.enum(['3m', '12m', 'ytd', 'all']).optional() }),
    run: async ({ period }, ctx) => {
      if (ctx.customerMode) return fail('Not available in Customer mode.');
      const p = await loadResellerPerformance(ctx.user, period ?? '12m');
      return { ok: true, period: p.period, from: p.from, to: p.to, channels: p.rows.map((r) => ({ id: r.key, name: r.label, status: r.status, signed: r.bookings, revenue: r.revenue, gp: r.gp, marginPct: { hardware: r.margin.hardware && Math.round(r.margin.hardware * 1000) / 10, annuity: r.margin.annuity && Math.round(r.margin.annuity * 1000) / 10, total: r.margin.total && Math.round(r.margin.total * 1000) / 10 }, annuitySharePct: r.annuityShare && Math.round(r.annuityShare * 100), mrrInForce: r.mrrBook, winRate: r.winRate, flags: r.flags })) };
    },
  }),
  tool({
    name: 'analyse_document',
    kind: 'read',
    description: 'Read a quote / proposal / PO the user uploaded (by document id): the extraction, the sense-check findings (VAT errors, below-list prices, approval breaches, missing details) and the matched customer/opportunity. Offer to open the review screen to create or update the opportunity.',
    schema: z.object({ documentId: z.string() }),
    run: async ({ documentId }, ctx) => {
      const doc = await prisma.opportunityDocument.findUnique({ where: { id: documentId } });
      if (!doc || doc.uploadedById !== ctx.user.id) return fail('Document not found.');
      const stored = doc.extraction as { extraction?: Record<string, unknown>; findings?: unknown[]; match?: unknown } | null;
      ctx.emit({ type: 'card', card: { kind: 'link', title: `Review “${doc.fileName}”`, href: `/deals/import/${doc.id}`, detail: doc.confirmedAt ? 'Already added to the pipeline.' : 'Check every value, then create or update the opportunity.' } });
      return { ok: true, fileName: doc.fileName, alreadyAdded: !!doc.confirmedAt, extraction: stored?.extraction, findings: stored?.findings, match: stored?.match, reviewUrl: `/deals/import/${doc.id}` };
    },
  }),

  // ───────────── actions ─────────────
  tool({
    name: 'navigate',
    kind: 'navigate',
    description: 'Take the user to a screen. Deal screens need a dealId; reseller and customer need an id.',
    schema: z.object({ screen: z.enum([...(Object.keys(SCREENS) as [keyof typeof SCREENS, ...(keyof typeof SCREENS)[]]), 'deal', 'compare', 'proposal', 'agreement', 'reseller', 'customer']), id: z.string().optional() }),
    run: async ({ screen, id }, ctx) => {
      let href: string;
      if (screen in SCREENS) href = SCREENS[screen as keyof typeof SCREENS];
      else {
        if (!id) return fail(`Which ${screen}? An id is needed.`);
        if (['deal', 'compare', 'proposal', 'agreement'].includes(screen)) {
          const got = await dealFor(ctx, id);
          if ('error' in got) return fail(got.error!);
          href = `/deals/${id}${screen === 'deal' ? '' : `/${screen}`}`;
        } else if (screen === 'reseller') {
          if (!(await prisma.reseller.findFirst({ where: { id, ...resellerScope(ctx.user) } }))) return fail('That reseller doesn’t exist or you can’t see it.');
          href = `/resellers/${id}`;
        } else href = `/customers/${id}`;
      }
      ctx.emit({ type: 'navigate', href });
      return { ok: true, opened: href };
    },
  }),
  tool({
    name: 'create_deal',
    kind: 'change',
    description: 'Create a new deal for a customer (direct) or a reseller, with a first scenario. Optionally set its lines and terms straight away. Opens it.',
    schema: z.object({ customerId: z.string().optional(), resellerId: z.string().optional(), title: z.string().min(2).max(120), type: z.enum(['RENTAL', 'SALE', 'CUSTOM']), endUser: z.string().max(160).optional(), patch: scenarioPatchSchema.optional() }),
    run: async ({ customerId, resellerId, title, type, endUser, patch }, ctx) => {
      if (!customerId === !resellerId) return fail('Give either a customerId or a resellerId (use list_customers).');
      const form = new FormData();
      form.set('title', title);
      form.set('type', type);
      form.set('party', customerId ? `c:${customerId}` : `r:${resellerId}`);
      if (endUser) form.set('endUserReference', endUser);
      const r = await createDeal({}, form);
      if (!r.ok || !r.id) return fail(r.error ?? Object.values(r.fieldErrors ?? {})[0] ?? 'Couldn’t create the deal.');
      await record(ctx, { tool: 'create_deal', input: { customerId, resellerId, title, type }, summary: `Created deal “${title}”`, dealId: r.id, undo: null, lines: [] });
      let extra: ToolResult | null = null;
      if (patch) extra = await patchScenario({ ...ctx, openDealId: r.id, scenarioCards: ctx.scenarioCards }, 'update_scenario', { dealId: r.id }, patch);
      ctx.emit({ type: 'navigate', href: `/deals/${r.id}` });
      return { ok: true, dealId: r.id, scenario: extra };
    },
  }),
  tool({
    name: 'create_opportunity',
    kind: 'change',
    description: 'Add an early lead to the pipeline with a few estimates, before any modelling (Lead or Qualified).',
    schema: z.object({ customerId: z.string().optional(), resellerId: z.string().optional(), newCustomerName: z.string().max(160).optional(), title: z.string().max(120).optional(), estUnits: z.number().int().min(0), estHardwareValue: z.number().min(0), estMrr: z.number().min(0), expectedCloseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), stage: z.enum(['LEAD', 'QUALIFIED']), endUser: z.string().max(160).optional() }),
    run: async (i, ctx) => {
      const r = await quickAddOpportunity({ party: i.customerId ? `c:${i.customerId}` : i.resellerId ? `r:${i.resellerId}` : null, newCustomerName: i.newCustomerName ?? '', title: i.title ?? '', estUnits: i.estUnits, estHardwareValue: i.estHardwareValue, estMrr: i.estMrr, expectedCloseDate: i.expectedCloseDate, stage: i.stage, endUserReference: i.endUser });
      if (!r.ok) return fail(r.error);
      await record(ctx, { tool: 'create_opportunity', input: i, summary: 'Added an opportunity to the pipeline', dealId: r.data.id, undo: null, lines: [`${i.estUnits} units · ${R(i.estHardwareValue)} hardware · ${R(i.estMrr)}/month · close ${i.expectedCloseDate}`] });
      ctx.emit({ type: 'card', card: { kind: 'link', title: 'Open the opportunity', href: `/deals/${r.data.id}` } });
      return { ok: true, dealId: r.data.id };
    },
  }),
  tool({
    name: 'clone_deal',
    kind: 'change',
    description: 'Clone a deal the user can see as a new draft for the same or another customer. Prices are kept; refreshCosts updates device costs from today’s catalogue. Opens the clone.',
    schema: z.object({ sourceDealId: z.string(), customerId: z.string(), title: z.string().min(2).max(120), refreshCosts: z.boolean().optional() }),
    run: async ({ sourceDealId, customerId, title, refreshCosts }, ctx) => {
      const r = await cloneDeal(sourceDealId, { customerId, title, refreshCosts: refreshCosts ?? true });
      if (!r.ok) return fail(r.error);
      await record(ctx, { tool: 'clone_deal', input: { sourceDealId, customerId, title }, summary: `Cloned into “${title}”`, dealId: r.data!.id, undo: null, lines: refreshCosts === false ? [] : ['Device costs refreshed from the catalogue'] });
      ctx.emit({ type: 'navigate', href: `/deals/${r.data!.id}` });
      return { ok: true, dealId: r.data!.id };
    },
  }),
  tool({
    name: 'add_scenario',
    kind: 'change',
    description: 'Add a scenario to a deal (a new structure carrying over the products, or a duplicate), then optionally set its inputs — e.g. "add a 24-month rental at R450 a month".',
    schema: z.object({ dealId: z.string().optional(), type: z.enum(['RENTAL', 'SALE', 'CUSTOM']), fromScenarioId: z.string().optional(), duplicate: z.boolean().optional(), patch: scenarioPatchSchema.optional() }),
    run: async ({ dealId, type, fromScenarioId, duplicate, patch }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      const locked = lockedReason(ctx, got.deal);
      if (locked) return fail(locked);
      const r = await addScenario(got.deal.id, { type, fromScenarioId, duplicate });
      if (!r.ok) return fail(r.error);
      const id = r.data!.draft.id;
      await record(ctx, { tool: 'add_scenario', input: { dealId: got.deal.id, type }, summary: `Added scenario “${r.data!.draft.name}”`, dealId: got.deal.id, undo: { kind: 'remove_scenario', dealId: got.deal.id, scenarioId: id }, lines: [] });
      ctx.emit({ type: 'changed', dealId: got.deal.id, areas: ['scenarios'] });
      const edited = patch ? await patchScenario(ctx, 'update_scenario', { dealId: got.deal.id, scenarioId: id }, patch) : null;
      return { ok: true, scenarioId: id, edited };
    },
  }),
  tool({
    name: 'update_scenario',
    kind: 'change',
    description: 'Change a scenario’s inputs: structure, term, product quantities and prices, installation fee, escalation, platform fee, custom schedule, funding, costs. Saved like a manual edit (new version if the deal was already issued); the user can Undo.',
    schema: dealRef.extend({ patch: scenarioPatchSchema }),
    run: async ({ dealId, scenarioId, patch }, ctx) => patchScenario(ctx, 'update_scenario', { dealId, scenarioId }, patch),
  }),
  tool({
    name: 'add_additional_cost',
    kind: 'change',
    description: 'Add a direct cost to a scenario, e.g. a monthly SIM cost of R35 per unit (classification ANNUITY) or installation labour (HARDWARE).',
    schema: dealRef.extend({ label: z.string().min(1).max(120), amount: z.number().min(0), frequency: z.enum(['ONCE_OFF', 'MONTHLY', 'ANNUAL']), basis: z.enum(['PER_UNIT', 'PER_DEAL']), classification: z.enum(['HARDWARE', 'ANNUITY']) }),
    run: async ({ dealId, scenarioId, ...c }, ctx) => patchScenario(ctx, 'add_additional_cost', { dealId, scenarioId }, { addCosts: [c] }),
  }),
  tool({
    name: 'set_funding',
    kind: 'change',
    description: 'Switch hardware funding between own cash and the funder, and set funder terms. Rental and custom scenarios only.',
    schema: dealRef.extend({ funding: scenarioPatchSchema.shape.funding.unwrap() }),
    run: async ({ dealId, scenarioId, funding }, ctx) => patchScenario(ctx, 'set_funding', { dealId, scenarioId }, { funding }),
  }),
  tool({
    name: 'select_scenario',
    kind: 'change',
    description: 'Make a scenario the selected (★) one that drives the pipeline, proposal and approval.',
    schema: z.object({ dealId: z.string().optional(), scenarioId: z.string() }),
    run: async ({ dealId, scenarioId }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      const prev = scenarioOf(got.deal);
      const r = await selectScenario(got.deal.id, scenarioId);
      if (!r.ok) return fail(r.error);
      const name = got.deal.scenarios.find((s) => s.id === scenarioId)?.name ?? 'scenario';
      await record(ctx, { tool: 'select_scenario', input: { dealId: got.deal.id, scenarioId }, summary: `Selected “${name}”`, dealId: got.deal.id, undo: prev ? { kind: 'select', dealId: got.deal.id, scenarioId: prev.id } : null, lines: prev ? [`★ ${prev.name} → ${name}`] : [] });
      ctx.emit({ type: 'changed', dealId: got.deal.id, areas: ['scenarios'] });
      return { ok: true };
    },
  }),
  tool({
    name: 'update_opportunity',
    kind: 'change',
    description: 'Pipeline changes: move the stage (Lead, Qualified, Modelling, Proposed, Negotiation, or Lost with a reason), or set the expected close date, a probability override, or the next action and due date. Approval, DraftSmith and Signed stages are set by their own workflows.',
    schema: z.object({
      dealId: z.string().optional(),
      stage: z.enum(['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'LOST']).optional(),
      lostReason: z.enum(['PRICE', 'COMPETITOR', 'NO_BUDGET', 'TIMING', 'OTHER']).optional(),
      expectedCloseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      probabilityPct: z.number().min(0).max(100).nullable().optional(),
      nextAction: z.string().max(200).nullable().optional(),
      nextActionDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    }),
    run: async ({ dealId, stage, lostReason, ...details }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      const d = got.deal;
      const lines: string[] = [];
      const undo: unknown[] = [];
      if (stage && stage !== d.stage) {
        if (stage === 'LOST' && !lostReason) return fail('A lost deal needs a reason: price, competitor, no budget, timing or other. Ask the user.');
        const r = await updateDealStage(d.id, { stage, lostReason });
        if (!r.ok) return fail(r.error);
        lines.push(`Stage ${STAGE_LABEL[d.stage]} → ${STAGE_LABEL[stage]}`);
        if (['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION'].includes(d.stage) && stage !== 'LOST') undo.push({ kind: 'stage', dealId: d.id, stage: d.stage });
      }
      const touched = Object.entries(details).filter(([, v]) => v !== undefined);
      if (touched.length) {
        const prev = { expectedCloseDate: d.expectedCloseDate?.toISOString().slice(0, 10) ?? null, probabilityPct: d.probabilityPct, nextAction: d.nextAction, nextActionDue: d.nextActionDue?.toISOString().slice(0, 10) ?? null };
        const next = { ...prev, ...Object.fromEntries(touched) } as typeof prev;
        const r = await updatePipelineDetails(d.id, next);
        if (!r.ok) return fail(r.error);
        for (const [k] of touched) lines.push(`${{ expectedCloseDate: 'Close date', probabilityPct: 'Probability', nextAction: 'Next action', nextActionDue: 'Next action due' }[k]}: ${String(prev[k as keyof typeof prev] ?? '—')} → ${String(next[k as keyof typeof next] ?? '—')}`);
        undo.push({ kind: 'pipeline', dealId: d.id, details: prev });
      }
      if (!lines.length) return { ok: true, note: 'Nothing changed.' };
      await record(ctx, { tool: 'update_opportunity', input: { dealId: d.id, stage, ...details }, summary: `${d.reference}: pipeline updated`, dealId: d.id, undo: undo.length ? { kind: 'group', steps: undo } : null, lines });
      ctx.emit({ type: 'changed', dealId: d.id, areas: ['pipeline'] });
      return { ok: true, changes: lines };
    },
  }),
  tool({
    name: 'generate_proposal',
    kind: 'confirm',
    description: 'Prepare the customer proposal for the selected scenario. Asks the user to confirm in the chat first; do not ask again in text.',
    schema: z.object({ dealId: z.string().optional() }),
    run: async ({ dealId }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      if (!got.deal.scenarios.length) return fail('Model the deal first — there is no scenario to propose.');
      return pending(ctx, 'generate_proposal', { dealId: got.deal.id }, got.deal.id, `Generate the customer proposal for ${got.deal.reference}?`, `Uses the ★ scenario “${scenarioOf(got.deal)?.name}”. Opens the proposal, ready to present or download as PDF.`, 'Generate proposal');
    },
  }),
  tool({
    name: 'submit_for_approval',
    kind: 'confirm',
    description: 'Submit the deal’s selected scenario for approval. Within every limit it is approved automatically; otherwise Management decides. Asks the user to confirm in the chat first; do not ask again in text.',
    schema: z.object({ dealId: z.string().optional(), note: z.string().max(500).optional().describe('Context for Management, e.g. why a limit is breached.') }),
    run: async ({ dealId, note }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      const locked = lockedReason(ctx, got.deal);
      if (locked) return fail(locked);
      const s = scenarioOf(got.deal);
      const r = s ? safeRun(scenarioToDraft(s)) : null;
      if (!s || !r) return fail('The selected scenario can’t be calculated yet.');
      const sum = summariseResult(r, { rules: await getSetting('approvalRules') }) as { approval?: { needsManagementApproval: boolean; reasons: string[] } };
      const needs = sum.approval?.needsManagementApproval;
      return pending(ctx, 'submit_for_approval', { dealId: got.deal.id, note }, got.deal.id, `Submit ${got.deal.reference} for approval?`, needs ? `Outside the limits (${sum.approval!.reasons.join('; ')}), so it goes to Management.` : 'Within every limit, so it will be approved automatically.', 'Submit');
    },
  }),
  tool({
    name: 'convert_to_agreement',
    kind: 'navigate',
    description: 'Open Convert to Agreement for an approved deal: the pre-flight review where the user checks the agreement pack before anything goes to DraftSmith. The advisor never sends to DraftSmith itself.',
    schema: z.object({ dealId: z.string().optional() }),
    run: async ({ dealId }, ctx) => {
      const got = await dealFor(ctx, dealId);
      if ('error' in got) return fail(got.error!);
      if (!['APPROVED', 'SENT_TO_DRAFTSMITH', 'SIGNED'].includes(got.deal.stage)) return fail(`The deal is ${STAGE_LABEL[got.deal.stage].toLowerCase()}. It needs to be approved before it can become an agreement — submit it for approval first.`);
      ctx.emit({ type: 'navigate', href: `/deals/${got.deal.id}/agreement` });
      return { ok: true, opened: 'pre-flight review', note: 'The user reviews and sends from this screen.' };
    },
  }),
];

async function pending(ctx: ToolCtx, toolName: string, input: Record<string, unknown>, dealId: string, title: string, detail: string, confirmLabel: string): Promise<ToolResult> {
  const row = await prisma.advisorAction.create({ data: { conversationId: ctx.conversationId, userId: ctx.user.id, turnId: ctx.turnId, tool: toolName, input: input as object, summary: title, dealId, status: 'pending' } });
  ctx.emit({ type: 'card', card: { kind: 'confirm', actionId: row.id, title, detail, confirmLabel, status: 'pending' } });
  return { ok: true, status: 'waiting_for_user_confirmation', note: 'A Confirm button is showing in the chat. Tell the user in one line what will happen; do not ask again in text and do not call this tool again.' };
}

export const toolByName = new Map(TOOLS.map((t) => [t.name, t]));

/** JSON schemas for the API: generated once, identical for every request (the API ties thinking to an unchanged tool list). */
export const TOOL_DEFINITIONS = TOOLS.map((t) => {
  const schema = z.toJSONSchema(t.schema, { io: 'input' }) as Record<string, unknown>;
  delete schema.$schema;
  return { name: t.name, description: t.description, input_schema: schema as { type: 'object'; [k: string]: unknown }, eager_input_streaming: true };
});
