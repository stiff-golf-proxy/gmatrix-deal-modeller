'use server';

import type { DealStage, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { canEditDeal, ensureDraftVersion, nextReference, writeScenario } from '@/lib/deals/repo';
import { autoScenarioName, DEFAULT_CUSTOM, DEFAULT_FUNDER, DEFAULT_ROLLOUT, DEFAULT_SUBSCRIPTION, DEFAULT_WORKSHEET, type ScenarioDraft } from '@/lib/deals/scenario';
import { normaliseCompany, sanityCheck } from '@/lib/quotes/checks';
import { ExtractionUnavailable, extractWithClaude } from '@/lib/quotes/extract';
import { fixtureExtraction } from '@/lib/quotes/fixture';
import { detectType, MAX_UPLOAD_BYTES, toContentBlocks } from '@/lib/quotes/read-file';
import { extractionSchema, type Extraction } from '@/lib/quotes/schema';
import { requirePermission } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { putObject } from '@/lib/storage';

type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

export interface StoredExtraction {
  extraction: Extraction;
  findings: { level: 'problem' | 'warning'; message: string }[];
  match: { customerId: string | null; customerName: string | null; dealId: string | null; dealLabel: string | null };
  model: string;
  usage: { input: number; output: number } | null;
}

/** Upload a document, have Claude read it, run the sense-checks and suggest matches. Nothing is created yet. */
export async function uploadDocument(form: FormData): Promise<Result<{ docId: string }>> {
  try {
    const user = await requirePermission('deals.create');
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Choose a file to upload.' };
    if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: 'That file is over 15 MB. Try a smaller copy.' };
    const type = detectType(file.name, file.type);
    if (!type) return { ok: false, error: 'Upload a PDF, Word, Excel, image, text or .eml file.' };
    const bytes = Buffer.from(await file.arrayBuffer());

    const [products, customers, rules, assumptions, advisor] = await Promise.all([
      prisma.product.findMany({ where: { active: true } }),
      prisma.customer.findMany({ select: { id: true, companyName: true, registrationNo: true } }),
      getSetting('approvalRules'),
      getSetting('assumptions'),
      getSetting('advisor'),
    ]);
    const catalogue = products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, aliases: p.aliases }));

    let extraction: Extraction;
    let model = 'fixture';
    let usage: StoredExtraction['usage'] = null;
    if (process.env.QUOTE_EXTRACTION_MODE === 'fixture') {
      extraction = fixtureExtraction(type.startsWith('text') || type === 'message/rfc822' ? bytes.toString('utf8') : '', catalogue);
    } else {
      const blocks = await toContentBlocks(bytes, type, file.name);
      const r = await extractWithClaude({ blocks, catalogue, model: advisor.model, customers: customers.map((c) => c.companyName) });
      extraction = r.extraction;
      model = r.model;
      usage = r.usage;
    }
    // Never trust a product id the model invented.
    extraction.lineItems = extraction.lineItems.map((l) => (l.productId && !products.some((p) => p.id === l.productId) ? { ...l, productId: null, matchConfidence: 0 } : l));

    const findings = sanityCheck(
      extraction,
      products.map((p) => ({ id: p.id, name: p.name, unitCost: Number(p.unitCost), listPrice: Number(p.defaultSalePrice), listMonthly: Number(p.defaultMonthlyFee) })),
      rules,
      assumptions.vatRatePct,
      new Date(),
    );

    // Matches: customer by registration number, then by normalised name; deal by reference, then the customer's open deal.
    const name = extraction.customer.name ? normaliseCompany(extraction.customer.name) : '';
    const customer =
      (extraction.customer.registrationNo && customers.find((c) => c.registrationNo === extraction.customer.registrationNo)) ||
      (name && customers.find((c) => normaliseCompany(c.companyName) === name)) ||
      (name.length > 3 && customers.find((c) => normaliseCompany(c.companyName).includes(name) || name.includes(normaliseCompany(c.companyName)))) ||
      null;
    const openStages = { notIn: ['SIGNED', 'LOST', 'LAPSED', 'SENT_TO_DRAFTSMITH'] as DealStage[] };
    // Only match deals this user can see, so a document can't reveal someone else's deal.
    const visible = can(user.role, 'deals.viewAll') ? {} : { ownerId: user.id };
    const deal = extraction.existingDealReference
      ? await prisma.deal.findFirst({ where: { reference: extraction.existingDealReference, isCurrentVersion: true, stage: openStages, ...visible } })
      : customer
        ? await prisma.deal.findFirst({ where: { customerId: customer.id, isCurrentVersion: true, stage: openStages, ...visible }, orderBy: { updatedAt: 'desc' } })
        : null;

    let fileKey = `unstored/${randomUUID()}`;
    if (process.env.BUCKET_NAME) {
      fileKey = `uploads/${new Date().toISOString().slice(0, 7)}/${randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
      await putObject(fileKey, bytes, type);
    }
    const confidences = [extraction.documentTypeConfidence, extraction.customer.nameConfidence, extraction.structureConfidence, extraction.termConfidence, ...extraction.lineItems.map((l) => l.matchConfidence)];
    const stored: StoredExtraction = { extraction, findings, match: { customerId: customer?.id ?? null, customerName: customer?.companyName ?? null, dealId: deal?.id ?? null, dealLabel: deal ? `${deal.reference} — ${deal.title}` : null }, model, usage };
    const doc = await prisma.opportunityDocument.create({
      data: { type: extraction.documentType.toLowerCase(), fileKey, fileName: file.name, mimeType: type, uploadedById: user.id, extraction: stored as unknown as Prisma.InputJsonValue, extractionVersion: 1, confidence: confidences.reduce((s, c) => s + c, 0) / confidences.length },
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'document.extracted', entityType: 'OpportunityDocument', entityId: doc.id, summary: `Read “${file.name}” (${extraction.documentType.toLowerCase().replace('_', ' ')}) with ${model}: ${findings.length} finding${findings.length === 1 ? '' : 's'}` });
    return { ok: true, data: { docId: doc.id } };
  } catch (e) {
    if (e instanceof ExtractionUnavailable) return { ok: false, error: e.message };
    console.error('[quotes] upload failed', e);
    return { ok: false, error: 'Something went wrong reading that file.' };
  }
}

const STAGE_ORDER: DealStage[] = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED'];
const STAGE_FOR_DOC: Record<Extraction['documentType'], DealStage> = { QUOTE: 'PROPOSED', PROPOSAL: 'PROPOSED', REVISED_QUOTE: 'PROPOSED', TENDER: 'QUALIFIED', PURCHASE_ORDER: 'NEGOTIATION', COUNTER_OFFER: 'NEGOTIATION', EMAIL: 'LEAD', OTHER: 'LEAD' };

const confirmSchema = z.object({
  extraction: extractionSchema,
  customerAction: z.enum(['existing', 'new']),
  customerId: z.string().nullable(),
  dealAction: z.enum(['new', 'update']),
  dealId: z.string().nullable(),
});

/**
 * The user has checked the review sheet. Create (or update) the customer and the opportunity from
 * the confirmed values, move the stage forward where the document justifies it, link the document,
 * and log what changed (brief §6.2).
 */
export async function confirmDocument(docId: string, input: z.input<typeof confirmSchema>): Promise<Result<{ dealId: string }>> {
  try {
    const user = await requirePermission('deals.create');
    const doc = await prisma.opportunityDocument.findUnique({ where: { id: docId } });
    if (!doc || doc.uploadedById !== user.id) return { ok: false, error: 'Document not found.' };
    if (doc.confirmedAt) return { ok: false, error: 'This document has already been added.' };
    const { extraction: e, customerAction, customerId, dealAction, dealId } = confirmSchema.parse(input);
    const assumptions = await getSetting('assumptions');
    const vat = assumptions.vatRatePct / 100;
    const ex = (n: number | null) => (n === null ? 0 : e.pricesIncludeVat ? n / (1 + vat) : n);

    // Customer
    let custId = customerId;
    if (customerAction === 'new') {
      if (!e.customer.name?.trim()) return { ok: false, error: 'Enter the customer’s name.' };
      const c = await prisma.customer.create({ data: { companyName: e.customer.name.trim(), registrationNo: e.customer.registrationNo, vatNo: e.customer.vatNo, contactPerson: e.customer.contactPerson, email: e.customer.email, phone: e.customer.phone, physicalAddress: e.customer.address } });
      custId = c.id;
      await audit({ actorId: user.id, actorLabel: user.email, action: 'customer.created', entityType: 'Customer', entityId: c.id, summary: `Added customer ${c.companyName} from “${doc.fileName}”` });
    }
    if (!custId) return { ok: false, error: 'Choose the customer.' };

    // Scenario from the confirmed values
    const products = await prisma.product.findMany({ where: { id: { in: e.lineItems.map((l) => l.productId).filter((x): x is string => !!x) } } });
    const type: ScenarioDraft['type'] = e.structure === 'SALE' ? 'SALE' : e.structure === 'RENTAL' || e.structure === 'PILOT' || e.structure === 'UNKNOWN' ? 'RENTAL' : 'CUSTOM';
    const a = assumptions;
    const draftBase: Omit<ScenarioDraft, 'id'> = {
      name: '',
      autoName: true,
      type,
      termMonths: Math.min(120, Math.max(1, Math.round(e.termMonths ?? 36))),
      installationFee: ex(e.installationFee),
      escalationPct: type === 'SALE' ? 0 : (e.escalationPct ?? a.escalationPct),
      platformFeeAnnual: a.platformFeeAnnual,
      discountRatePct: a.discountRatePct,
      billingTiming: 'ARREARS',
      salePaymentMonth: 0,
      fundingType: 'OWN_CASH',
      funder: DEFAULT_FUNDER,
      custom: e.structure === 'HYBRID' ? { ...DEFAULT_CUSTOM, depositPct: 100, instalments: 0 } : { ...DEFAULT_CUSTOM, depositPct: e.depositPct ?? DEFAULT_CUSTOM.depositPct, instalments: Math.round(e.instalments ?? DEFAULT_CUSTOM.instalments) },
      lines: e.lineItems
        .filter((l) => l.quantity > 0)
        .map((l) => {
          const p = products.find((x) => x.id === l.productId);
          return { productId: p?.id ?? null, description: p?.name ?? l.description.slice(0, 160), quantity: Math.round(l.quantity), unitCost: p ? Number(p.unitCost) : 0, unitSalePrice: ex(l.unitPrice), monthlyFee: ex(l.monthlyFee) };
        }),
      additionalCosts: [],
      saleServiceFees: false,
      worksheet: { ...DEFAULT_WORKSHEET },
      services: [],
      capitalSchedule: [],
      supplierSchedule: [],
      subscription: { ...DEFAULT_SUBSCRIPTION },
      costEscalationPct: 0,
      rollout: { ...DEFAULT_ROLLOUT },
    };
    const target = STAGE_FOR_DOC[e.documentType];
    const changes: string[] = [];
    let finalDealId: string;

    if (dealAction === 'update' && dealId) {
      const deal = await prisma.deal.findUnique({ where: { id: dealId }, include: { scenarios: true } });
      if (!deal || !deal.isCurrentVersion) return { ok: false, error: 'That opportunity no longer exists.' };
      // A signed, sent or closed deal is never changed by a document; that needs a new opportunity.
      if (!canEditDeal(user, deal)) return { ok: false, error: 'That opportunity is locked (sent, signed or closed) or isn’t yours. Create a new opportunity instead.' };
      // A document changes the terms like a manual edit does: archive an issued version and withdraw any
      // pending or granted approval first, so approved terms can never be swapped underneath it.
      const v = await prisma.$transaction((tx) => ensureDraftVersion(dealId, tx));
      if (v.versioned) changes.push(`started version ${v.version}`);
      const current = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, include: { scenarios: true } });
      if (current.stage !== deal.stage) changes.push(`approval withdrawn (${deal.stage.toLowerCase().replace('_', ' ')} → ${current.stage.toLowerCase()})`);
      deal.stage = current.stage;
      deal.versionLockedAt = current.versionLockedAt;
      const sortOrder = current.scenarios.length;
      await prisma.$transaction(async (tx) => {
        const s = await tx.dealScenario.create({ data: { dealId, name: 'From document', type, termMonths: draftBase.termMonths, discountRatePct: draftBase.discountRatePct, sortOrder } });
        const draft = { ...draftBase, saleServiceFees: deal.channel === 'RESELLER', id: s.id, name: `${autoScenarioName(draftBase)} (${e.documentType === 'PURCHASE_ORDER' ? 'PO' : 'revised'})`.slice(0, 60), autoName: false };
        await writeScenario(dealId, draft, tx);
        await tx.dealScenario.updateMany({ where: { dealId }, data: { selected: false } });
        await tx.dealScenario.update({ where: { id: s.id }, data: { selected: true } });
      });
      changes.push(`added scenario from “${doc.fileName}” and selected it`);
      if (STAGE_ORDER.indexOf(target) > STAGE_ORDER.indexOf(deal.stage) && STAGE_ORDER.includes(deal.stage)) {
        await prisma.deal.update({ where: { id: dealId }, data: { stage: target, stageChangedAt: new Date(), versionLockedAt: ['PROPOSED', 'NEGOTIATION'].includes(target) ? (deal.versionLockedAt ?? new Date()) : deal.versionLockedAt, stageHistory: { create: { fromStage: deal.stage, toStage: target, changedBy: user.id } } } });
        changes.push(`moved ${deal.stage.toLowerCase()} → ${target.toLowerCase()}`);
      }
      finalDealId = dealId;
    } else {
      const reference = await nextReference();
      const title = (e.summary || `${e.customer.name ?? 'Opportunity'} — from ${doc.fileName}`).slice(0, 120);
      const deal = await prisma.$transaction(async (tx) => {
        const d = await tx.deal.create({
          data: { reference, title, customerId: custId, ownerId: user.id, stage: target, versionLockedAt: ['PROPOSED', 'NEGOTIATION'].includes(target) ? new Date() : null, endUserReference: e.endUser, features: [...(e.slaQuoted ? ['SLA'] : []), ...(e.personalDataProcessed ? ['PERSONAL_DATA'] : [])], expectedCloseDate: e.startDate ? new Date(e.startDate) : null, stageHistory: { create: { toStage: target, changedBy: user.id } } },
        });
        const s = await tx.dealScenario.create({ data: { dealId: d.id, name: 'From document', type, termMonths: draftBase.termMonths, discountRatePct: draftBase.discountRatePct, selected: true, sortOrder: 0 } });
        await writeScenario(d.id, { ...draftBase, id: s.id, name: autoScenarioName(draftBase) }, tx);
        return d;
      });
      changes.push(`created ${reference} at ${target.toLowerCase()}`);
      finalDealId = deal.id;
    }

    const stored = doc.extraction as unknown as StoredExtraction;
    await prisma.opportunityDocument.update({ where: { id: docId }, data: { dealId: finalDealId, confirmedAt: new Date(), extraction: { ...stored, confirmed: e } as unknown as Prisma.InputJsonValue } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'document.confirmed', entityType: 'Deal', entityId: finalDealId, summary: `From “${doc.fileName}”: ${changes.join('; ')}`, before: stored.extraction, after: e });
    revalidatePath('/deals');
    return { ok: true, data: { dealId: finalDealId } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Something went wrong.' };
  }
}
