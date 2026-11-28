'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { prepareAgreementPack, setupJson, type AgreementSetup } from '@/lib/agreements/prepare';
import { DEFAULT_FIELD_MAP } from '@/lib/agreements/fields';
import { prisma } from '@/lib/db';
import { canEditDeal } from '@/lib/deals/repo';
import { draftsmith, draftsmithMode, withRetry } from '@/lib/integrations/draftsmith';
import { applyContractEvent } from '@/lib/integrations/draftsmith/events';
import { requirePermission, requireUser } from '@/lib/session';

type Result = { ok: true; message: string } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });

const setupSchema = z.object({
  features: z.array(z.enum(['SLA', 'PERSONAL_DATA'])),
  inputs: z.record(z.string(), z.string().max(2000)),
  add: z.array(z.string()).max(20),
  remove: z.array(z.string()).max(20),
  overrideReason: z.string().max(500),
});

/** Save the pre-flight inputs: special features, typed-in fields and pack overrides. Not versioned. */
export async function saveAgreementSetup(dealId: string, input: z.input<typeof setupSchema>): Promise<Result> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal || !(canEditDeal(user, deal) || deal.stage === 'APPROVED')) throw new Error('This deal can’t be changed.');
    if (deal.ownerId !== user.id && user.role === 'SALES') throw new Error('Not allowed.');
    const { features, ...setup } = setupSchema.parse(input);
    await prisma.deal.update({ where: { id: dealId }, data: { features, agreementSetup: setupJson(setup) } });
    return { ok: true, message: 'Saved.' };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Push the confirmed pack to DraftSmith (brief §10.2): one request per agreement, linked by a shared
 * pack reference, each with an idempotency key (deal id : version : template) so a retry never
 * creates a duplicate contract. Only for approved deals with every required field filled.
 */
export async function sendToDraftSmith(dealId: string): Promise<Result> {
  try {
    const user = await requirePermission('deals.pushToDraftSmith');
    const prepared = await prepareAgreementPack(dealId, user);
    if (!prepared || 'error' in prepared) throw new Error(prepared && 'error' in prepared ? prepared.error : 'Deal not found.');
    const { deal, pack, blockers, setup, summary } = prepared;
    if (deal.ownerId !== user.id && user.role === 'SALES') throw new Error('Only the owner can send this deal.');
    if (blockers.length) throw new Error(blockers.join(' '));

    const packReference = `${deal.reference}-v${deal.version}`;
    const client = draftsmith();
    const outcomes: { name: string; ok: boolean; contractId?: string; error?: string }[] = [];

    for (const item of pack) {
      if (item.existing && item.existing.status !== 'failed' && item.existing.status !== 'pending') {
        outcomes.push({ name: item.name, ok: true, contractId: item.existing.draftsmithContractId ?? undefined });
        continue;
      }
      const idempotencyKey = `${deal.id}:${deal.version}:${item.draftsmithTemplateId}`;
      const fields = Object.fromEntries(item.fields.map((f) => [f.key, f.value]));
      const request = { templateId: item.draftsmithTemplateId, packReference, idempotencyKey, externalReference: { dealId: deal.id, dealVersion: deal.version }, fields, legalReviewItems: [] as string[] };
      const sync = await prisma.draftSmithSync.upsert({
        where: { idempotencyKey },
        create: { dealId: deal.id, idempotencyKey, payload: request as unknown as Prisma.InputJsonValue, status: 'queued' },
        update: { payload: request as unknown as Prisma.InputJsonValue, status: 'queued' },
      });
      try {
        const { value, attempts } = await withRetry(() => client.createContract(request));
        await prisma.draftSmithSync.update({ where: { id: sync.id }, data: { status: 'sent', draftsmithContractId: value.contractId, response: value as unknown as Prisma.InputJsonValue, attempts: { increment: attempts }, lastError: null } });
        await prisma.dealAgreement.deleteMany({ where: { dealId: deal.id, dealVersion: deal.version, templateId: item.templateId } });
        await prisma.dealAgreement.create({
          data: {
            dealId: deal.id,
            dealVersion: deal.version,
            templateId: item.templateId,
            selectionReason: item.reason,
            overridden: item.overridden || setup.remove.length > 0,
            overrideReason: item.overridden || setup.remove.length ? setup.overrideReason || null : null,
            fields: item.fields.map((f) => ({ field: f.key, value: f.value, source: f.source })) as unknown as Prisma.InputJsonValue,
            draftsmithContractId: value.contractId,
            status: value.status,
          },
        });
        outcomes.push({ name: item.name, ok: true, contractId: value.contractId });
      } catch (e) {
        await prisma.draftSmithSync.update({ where: { id: sync.id }, data: { status: 'failed', lastError: (e as Error).message.slice(0, 500), attempts: { increment: 1 } } });
        outcomes.push({ name: item.name, ok: false, error: (e as Error).message });
      }
    }

    const failed = outcomes.filter((o) => !o.ok);
    if (failed.length === 0) {
      await prisma.deal.update({ where: { id: deal.id }, data: { stage: 'SENT_TO_DRAFTSMITH', stageChangedAt: new Date(), stageHistory: { create: { fromStage: deal.stage, toStage: 'SENT_TO_DRAFTSMITH', changedBy: user.id } } } });
    }
    await audit({
      actorId: user.id,
      actorLabel: user.email,
      action: failed.length ? 'draftsmith.send_partial' : 'draftsmith.sent',
      entityType: 'Deal',
      entityId: deal.id,
      summary: `${failed.length ? 'Partly sent' : 'Sent'} ${deal.reference} v${deal.version} to DraftSmith (${draftsmithMode()}): ${outcomes.map((o) => `${o.name} ${o.ok ? '✓' : '✗'}`).join(', ')}`,
      after: { summary, packReference, outcomes, overrides: { add: setup.add, remove: setup.remove, reason: setup.overrideReason } },
    });
    revalidatePath(`/deals/${deal.id}`);
    revalidatePath(`/deals/${deal.id}/agreement`);
    if (failed.length) return { ok: false, error: `${failed.length} of ${outcomes.length} agreements didn’t reach DraftSmith: ${failed.map((f) => `${f.name} (${f.error})`).join('; ')}. Sending again is safe — nothing is duplicated.` };
    return { ok: true, message: `Sent ${outcomes.length} agreement${outcomes.length === 1 ? '' : 's'} to DraftSmith as pack ${packReference}.` };
  } catch (e) {
    return fail(e);
  }
}

/** Mock mode only: play a DraftSmith event (e.g. signed) through the same handler the webhook uses. */
export async function simulateContractEvent(dealId: string, event: 'contract.sent' | 'contract.viewed' | 'contract.signed'): Promise<Result> {
  try {
    const user = await requireUser();
    if (draftsmithMode() !== 'mock') throw new Error('Only available while DraftSmith is in mock mode.');
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal || (deal.ownerId !== user.id && user.role === 'SALES')) throw new Error('Not allowed.');
    const agreements = await prisma.dealAgreement.findMany({ where: { dealId, dealVersion: deal.version, draftsmithContractId: { not: null } } });
    if (!agreements.length) throw new Error('Nothing has been sent to DraftSmith yet.');
    for (const a of agreements) {
      await applyContractEvent({ id: `sim_${a.id}_${event}_${Date.now()}`, event, occurredAt: new Date().toISOString(), contractId: a.draftsmithContractId!, externalReference: { dealId, dealVersion: deal.version } });
    }
    revalidatePath(`/deals/${dealId}`);
    revalidatePath(`/deals/${dealId}/agreement`);
    return { ok: true, message: `Simulated “${event.replace('contract.', '')}” for ${agreements.length} agreement${agreements.length === 1 ? '' : 's'}.` };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Settings → Agreements (Admin) ─────────────

/** Pull templates and field schemas from DraftSmith; new templates become available without code changes. */
export async function syncTemplates(): Promise<Result> {
  try {
    const admin = await requirePermission('settings.edit');
    const { value: templates } = await withRetry(() => draftsmith().listTemplates());
    let added = 0;
    let updated = 0;
    for (const t of templates) {
      const existing = await prisma.agreementTemplate.findUnique({ where: { draftsmithTemplateId: t.id } });
      if (existing) {
        await prisma.agreementTemplate.update({ where: { id: existing.id }, data: { name: t.name, type: t.type, status: t.status, fieldSchema: t.fields as unknown as Prisma.InputJsonValue, lastSyncedAt: new Date() } });
        updated++;
      } else {
        const fieldMap = Object.fromEntries(t.fields.filter((f) => DEFAULT_FIELD_MAP[f.key]).map((f) => [f.key, DEFAULT_FIELD_MAP[f.key]!]));
        await prisma.agreementTemplate.create({ data: { draftsmithTemplateId: t.id, name: t.name, type: t.type, status: t.status, fieldSchema: t.fields as unknown as Prisma.InputJsonValue, fieldMap, lastSyncedAt: new Date() } });
        added++;
      }
    }
    await audit({ actorId: admin.id, actorLabel: admin.email, action: 'settings.agreements.synced', summary: `Synced ${templates.length} templates from DraftSmith (${added} new, ${updated} updated)` });
    revalidatePath('/settings/agreements');
    return { ok: true, message: `Synced ${templates.length} templates — ${added} new, ${updated} updated.` };
  } catch (e) {
    return fail(e);
  }
}

export async function setTemplateActive(id: string, active: boolean): Promise<Result> {
  try {
    const admin = await requirePermission('settings.edit');
    const t = await prisma.agreementTemplate.update({ where: { id }, data: { active } });
    await audit({ actorId: admin.id, actorLabel: admin.email, action: 'settings.agreements.template', entityType: 'AgreementTemplate', entityId: id, summary: `${active ? 'Activated' : 'Deactivated'} ${t.name}` });
    revalidatePath('/settings/agreements');
    return { ok: true, message: 'Saved.' };
  } catch (e) {
    return fail(e);
  }
}

/** Rules are versioned: a change writes a new version of the rule and retires the old one. */
export async function setRuleActive(ruleId: string, active: boolean): Promise<Result> {
  try {
    const admin = await requirePermission('settings.edit');
    const r = await prisma.agreementRule.findUniqueOrThrow({ where: { id: ruleId } });
    await prisma.$transaction([
      prisma.agreementRule.update({ where: { id: ruleId }, data: { current: false } }),
      prisma.agreementRule.create({ data: { ruleKey: r.ruleKey, version: r.version + 1, current: true, priority: r.priority, description: r.description, conditions: r.conditions as Prisma.InputJsonValue, templateIds: r.templateIds, mode: r.mode, active, createdBy: admin.id } }),
    ]);
    await audit({ actorId: admin.id, actorLabel: admin.email, action: 'settings.agreements.rule', entityType: 'AgreementRule', entityId: r.ruleKey, summary: `${active ? 'Enabled' : 'Disabled'} rule “${r.description}” (v${r.version + 1})`, before: { active: r.active }, after: { active } });
    revalidatePath('/settings/agreements');
    return { ok: true, message: 'Saved.' };
  } catch (e) {
    return fail(e);
  }
}

export async function testDraftSmithConnection(): Promise<Result> {
  try {
    await requirePermission('settings.view');
    const r = await draftsmith().testConnection();
    return r.ok ? { ok: true, message: `Connected to ${r.tenant} (${draftsmithMode()} mode).` } : { ok: false, error: r.error ?? 'Could not connect.' };
  } catch (e) {
    return fail(e);
  }
}

export type { AgreementSetup };
