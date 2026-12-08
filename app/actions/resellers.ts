'use server';

import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { draftsmith, draftsmithAvailable, draftsmithMode, mockAllowed, NOT_CONNECTED, withRetry } from '@/lib/integrations/draftsmith';
import { applyContractEvent } from '@/lib/integrations/draftsmith/events';
import { isCountryCode } from '@/lib/geo/countries';
import { canEditReseller, resellerName } from '@/lib/resellers/access';
import { loadAgreementDraft } from '@/lib/resellers/agreement-data';
import { requirePermission, requireUser, type CurrentUser } from '@/lib/session';
import { deleteObject, putObject } from '@/lib/storage';

type Result<T = null> = { ok: true; data: T; message?: string } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? 'Check the values.') : e instanceof Error ? e.message : 'Something went wrong.' });

const optText = (max = 200) => z.string().trim().max(max).nullable().transform((v) => v || null);
const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().or(z.literal('').transform(() => null));
const optNum = (max = 1e12) => z.number().finite().min(0).max(max).nullable();
const toDate = (v: string | null) => (v ? new Date(`${v}T00:00:00Z`) : null);

async function editable(user: CurrentUser, resellerId: string) {
  const r = await prisma.reseller.findUnique({ where: { id: resellerId } });
  if (!r || !canEditReseller(user, r)) throw new Error('You can’t change this reseller.');
  return r;
}

const refresh = (id?: string) => {
  revalidatePath('/resellers');
  revalidatePath('/strategy/network');
  if (id) revalidatePath(`/resellers/${id}`);
};

// ───────────── Details & commercial terms ─────────────

const resellerSchema = z.object({
  registeredName: z.string().trim().min(2, 'Enter the registered name.').max(160),
  tradingName: optText(160),
  registrationNo: optText(40),
  vatNo: optText(40),
  bbbeeLevel: z.number().int().min(1).max(8).nullable(),
  bbbeeExpiry: optDate,
  physicalAddress: optText(300),
  postalAddress: optText(300),
  region: optText(80),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .nullable()
    .transform((v) => v || null)
    .refine((v) => v === null || isCountryCode(v), 'Choose a country from the list.')
    .optional(),
  city: optText(80).optional(),
  website: optText(300).optional(),
  latitude: z.number().finite().min(-90, 'Latitude runs from −90 to 90.').max(90, 'Latitude runs from −90 to 90.').nullable().optional(),
  longitude: z.number().finite().min(-180, 'Longitude runs from −180 to 180.').max(180, 'Longitude runs from −180 to 180.').nullable().optional(),
  status: z.enum(['PROSPECT', 'ACTIVE', 'SUSPENDED', 'TERMINATED']),
  creditTermsDays: z.number().int().min(0).max(365).nullable(),
  creditLimit: optNum(),
  territory: optText(200),
  exclusivity: z.boolean(),
  volumeTargetUnits: z.number().int().min(0).max(10_000_000).nullable(),
  annuityTargetMrr: optNum(),
  agreementStart: optDate,
  agreementEnd: optDate,
  renewalDate: optDate,
  accountManagerId: z.string().nullable(),
});
export type ResellerInput = z.input<typeof resellerSchema>;

export async function saveReseller(id: string | null, input: ResellerInput): Promise<Result<{ id: string }>> {
  try {
    const user = await requireUser();
    const v = resellerSchema.parse(input);
    if (v.agreementStart && v.agreementEnd && v.agreementEnd < v.agreementStart) throw new Error('The agreement can’t end before it starts.');
    if ((v.latitude == null) !== (v.longitude == null)) throw new Error('Enter both latitude and longitude, or leave both blank to pin the reseller at the centre of its country.');
    // Only Admin and Management assign account managers; a salesperson manages what they add.
    const manager = can(user.role, 'resellers.viewAll') ? v.accountManagerId : undefined;
    if (manager) {
      const m = await prisma.user.findFirst({ where: { id: manager, active: true } });
      if (!m) throw new Error('Choose an active user as account manager.');
    }
    const data = { ...v, bbbeeExpiry: toDate(v.bbbeeExpiry), agreementStart: toDate(v.agreementStart), agreementEnd: toDate(v.agreementEnd), renewalDate: toDate(v.renewalDate), accountManagerId: manager };
    if (manager === undefined) delete (data as Partial<typeof data>).accountManagerId;
    if (!id) {
      if (!can(user.role, 'deals.create')) throw new Error('Not allowed.');
      const r = await prisma.reseller.create({ data: { ...data, accountManagerId: manager ?? user.id } as Prisma.ResellerUncheckedCreateInput });
      await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.created', entityType: 'Reseller', entityId: r.id, summary: `Added reseller ${resellerName(r)}`, after: v });
      refresh(r.id);
      return { ok: true, data: { id: r.id } };
    }
    const before = await editable(user, id);
    const r = await prisma.reseller.update({ where: { id }, data: data as Prisma.ResellerUncheckedUpdateInput });
    const changed = Object.keys(v).filter((k) => String((before as Record<string, unknown>)[k] ?? '') !== String((r as Record<string, unknown>)[k] ?? ''));
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.updated', entityType: 'Reseller', entityId: id, summary: `Updated ${resellerName(r)}${changed.length ? `: ${changed.join(', ')}` : ''}`, before, after: r });
    refresh(id);
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Contacts ─────────────

const contactSchema = z.object({ name: z.string().trim().min(2, 'Enter a name.').max(120), role: optText(80), email: z.email('Enter a valid email.').nullable().or(z.literal('').transform(() => null)), phone: optText(40), isDirector: z.boolean() });

export async function saveContact(resellerId: string, contactId: string | null, input: z.input<typeof contactSchema>): Promise<Result> {
  try {
    const user = await requireUser();
    const r = await editable(user, resellerId);
    const v = contactSchema.parse(input);
    if (contactId) await prisma.resellerContact.update({ where: { id: contactId, resellerId }, data: v });
    else await prisma.resellerContact.create({ data: { ...v, resellerId } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.contact_saved', entityType: 'Reseller', entityId: resellerId, summary: `${contactId ? 'Updated' : 'Added'} contact ${v.name} at ${resellerName(r)}` });
    refresh(resellerId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteContact(resellerId: string, contactId: string): Promise<Result> {
  try {
    const user = await requireUser();
    const r = await editable(user, resellerId);
    const c = await prisma.resellerContact.delete({ where: { id: contactId, resellerId } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.contact_removed', entityType: 'Reseller', entityId: resellerId, summary: `Removed contact ${c.name} at ${resellerName(r)}` });
    refresh(resellerId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Price lists ─────────────

const priceListSchema = z.object({
  name: z.string().trim().min(1, 'Name the price list.').max(80),
  hardwareDiscountPct: z.number().min(0).max(100).nullable(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date it applies from.'),
  effectiveTo: optDate,
  items: z.array(z.object({ productId: z.string(), wholesalePrice: optNum(), monthlyServiceFee: optNum(), monthlyRentalFee: optNum() })).max(500),
});
export type PriceListInput = z.input<typeof priceListSchema>;

/**
 * Save a price list. Deals snapshot prices on their lines, so changing a list never changes an
 * existing deal — it only changes what new lines are pre-filled with.
 */
export async function savePriceList(resellerId: string, priceListId: string | null, input: PriceListInput): Promise<Result<{ id: string }>> {
  try {
    const user = await requireUser();
    const r = await editable(user, resellerId);
    const v = priceListSchema.parse(input);
    if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) throw new Error('The end date is before the start date.');
    const items = v.items.filter((i) => i.wholesalePrice !== null || i.monthlyServiceFee !== null || i.monthlyRentalFee !== null);
    const known = await prisma.product.count({ where: { id: { in: items.map((i) => i.productId) } } });
    if (known !== items.length) throw new Error('A product on the list no longer exists.');
    const data = { name: v.name, hardwareDiscountPct: v.hardwareDiscountPct, effectiveFrom: toDate(v.effectiveFrom)!, effectiveTo: toDate(v.effectiveTo) };
    const pl = await prisma.$transaction(async (tx) => {
      const row = priceListId ? await tx.resellerPriceList.update({ where: { id: priceListId, resellerId }, data }) : await tx.resellerPriceList.create({ data: { ...data, resellerId } });
      await tx.resellerPriceListItem.deleteMany({ where: { priceListId: row.id } });
      if (items.length) await tx.resellerPriceListItem.createMany({ data: items.map((i) => ({ ...i, priceListId: row.id })) });
      return row;
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.price_list_saved', entityType: 'Reseller', entityId: resellerId, summary: `${priceListId ? 'Updated' : 'Added'} price list “${v.name}” for ${resellerName(r)} (${items.length} item prices${v.hardwareDiscountPct !== null ? `, ${v.hardwareDiscountPct}% off list hardware` : ''})`, after: v });
    refresh(resellerId);
    return { ok: true, data: { id: pl.id } };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Documents ─────────────

const DOC_TYPES = ['agreement', 'addendum', 'bbbee', 'registration', 'tax_clearance', 'other'] as const;
const MAX_BYTES = 15 * 1024 * 1024;

export async function uploadResellerDocument(form: FormData): Promise<Result> {
  try {
    const user = await requireUser();
    const resellerId = String(form.get('resellerId') ?? '');
    const r = await editable(user, resellerId);
    const type = z.enum(DOC_TYPES).parse(form.get('type'));
    const expiresAt = optDate.parse(form.get('expiresAt') || null);
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) throw new Error('Choose a file.');
    if (file.size > MAX_BYTES) throw new Error('Files can be up to 15 MB.');
    let fileKey = `unstored/${randomUUID()}`;
    if (process.env.BUCKET_NAME) {
      fileKey = `resellers/${resellerId}/${randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
      await putObject(fileKey, Buffer.from(await file.arrayBuffer()), file.type || 'application/octet-stream');
    }
    const doc = await prisma.resellerDocument.create({ data: { resellerId, type, fileKey, fileName: file.name.slice(0, 200), expiresAt: toDate(expiresAt), uploadedById: user.id, status: type === 'agreement' || type === 'addendum' ? 'signed' : null } });
    if (type === 'bbbee' && expiresAt) await prisma.reseller.update({ where: { id: resellerId }, data: { bbbeeExpiry: toDate(expiresAt) } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.document_uploaded', entityType: 'Reseller', entityId: resellerId, summary: `Uploaded ${type.replace('_', ' ')} “${doc.fileName}” for ${resellerName(r)}${expiresAt ? `, expires ${expiresAt}` : ''}` });
    refresh(resellerId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteResellerDocument(resellerId: string, docId: string): Promise<Result> {
  try {
    const user = await requireUser();
    const r = await editable(user, resellerId);
    const doc = await prisma.resellerDocument.findFirst({ where: { id: docId, resellerId } });
    if (!doc) throw new Error('Document not found.');
    if (doc.draftsmithContractId) throw new Error('Agreements from DraftSmith stay on record.');
    await prisma.resellerDocument.delete({ where: { id: docId } });
    if (process.env.BUCKET_NAME && !doc.fileKey.startsWith('unstored/')) await deleteObject(doc.fileKey).catch(() => undefined);
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.document_removed', entityType: 'Reseller', entityId: resellerId, summary: `Removed “${doc.fileName}” from ${resellerName(r)}` });
    refresh(resellerId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Notes & activity ─────────────

const noteSchema = z.object({ kind: z.enum(['note', 'meeting', 'review', 'issue']), body: z.string().trim().min(2, 'Write the note.').max(4000) });

export async function addResellerNote(resellerId: string, input: z.input<typeof noteSchema>): Promise<Result> {
  try {
    const user = await requireUser();
    const r = await editable(user, resellerId);
    const v = noteSchema.parse(input);
    await prisma.resellerNote.create({ data: { ...v, resellerId, authorId: user.id } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.note_added', entityType: 'Reseller', entityId: resellerId, summary: `Added a ${v.kind} to ${resellerName(r)}` });
    refresh(resellerId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Reseller agreement through DraftSmith (§9.2) ─────────────

/** Generate the Reseller Supply Agreement (or its renewal) in DraftSmith from the reseller's record. */
export async function sendResellerAgreement(resellerId: string, renewal: boolean): Promise<Result> {
  try {
    const user = await requirePermission('deals.pushToDraftSmith');
    if (!draftsmithAvailable()) throw new Error(NOT_CONNECTED);
    await editable(user, resellerId);
    const { r, template, fields } = await loadAgreementDraft(resellerId);
    if (!r) throw new Error('Reseller not found.');
    if (!template) throw new Error('No active Reseller Supply Agreement template. Sync templates in Settings → Agreements.');
    const missing = fields.filter((f) => f.missing);
    if (missing.length) throw new Error(`Fill these first: ${missing.map((f) => f.label).join(', ')}.`);
    const cycle = renewal ? `renewal-${r.agreementEnd?.toISOString().slice(0, 10) ?? 'open'}` : `initial-${r.agreementStart?.toISOString().slice(0, 10) ?? 'open'}`;
    const idempotencyKey = `reseller:${r.id}:${template.draftsmithTemplateId}:${cycle}`;
    const existing = await prisma.resellerDocument.findFirst({ where: { resellerId, draftsmithContractId: { not: null }, fileKey: `draftsmith:${idempotencyKey}` } });
    if (existing) return { ok: true, data: null, message: 'Already in DraftSmith — nothing was duplicated.' };
    const { value } = await withRetry(() =>
      draftsmith().createContract({ templateId: template.draftsmithTemplateId, packReference: `RSA-${r.registrationNo ?? r.id.slice(-6)}-${cycle}`, idempotencyKey, externalReference: { resellerId: r.id }, fields: Object.fromEntries(fields.map((f) => [f.key, f.value])), legalReviewItems: [] }),
    );
    await prisma.resellerDocument.create({ data: { resellerId, type: renewal ? 'renewal' : 'agreement', fileKey: `draftsmith:${idempotencyKey}`, fileName: `${template.name}${renewal ? ' (renewal)' : ''}`, expiresAt: r.agreementEnd, draftsmithContractId: value.contractId, status: value.status === 'draft' ? 'draft' : 'generated', uploadedById: user.id } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'reseller.agreement_sent', entityType: 'Reseller', entityId: resellerId, summary: `Generated ${template.name}${renewal ? ' renewal' : ''} for ${resellerName(r)} in DraftSmith (${draftsmithMode()})`, after: { contractId: value.contractId, fields } });
    refresh(resellerId);
    return { ok: true, data: null, message: `${template.name} generated in DraftSmith.` };
  } catch (e) {
    return fail(e);
  }
}

/** Mock mode only: play a DraftSmith event for the reseller's agreements. */
export async function simulateResellerAgreementEvent(resellerId: string, event: 'contract.sent' | 'contract.signed'): Promise<Result> {
  try {
    const user = await requireUser();
    if (!mockAllowed()) throw new Error('Only available while DraftSmith is in mock mode on staging.');
    await editable(user, resellerId);
    const docs = await prisma.resellerDocument.findMany({ where: { resellerId, draftsmithContractId: { not: null }, status: { notIn: ['signed', 'expired'] } } });
    if (!docs.length) throw new Error('No open agreement in DraftSmith.');
    for (const d of docs) await applyContractEvent({ id: `sim_${d.id}_${event}_${Date.now()}`, event, occurredAt: new Date().toISOString(), contractId: d.draftsmithContractId!, externalReference: { resellerId } });
    refresh(resellerId);
    return { ok: true, data: null, message: `Simulated “${event.replace('contract.', '')}”.` };
  } catch (e) {
    return fail(e);
  }
}
