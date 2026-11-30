import 'server-only';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import type { WebhookPayload } from './types';

const STATUS: Record<WebhookPayload['event'], string> = {
  'contract.generated': 'generated',
  'contract.sent': 'sent',
  'contract.viewed': 'viewed',
  'contract.signed': 'signed',
  'contract.expired': 'expired',
  'contract.lapsed': 'expired',
};

/**
 * Apply a verified DraftSmith event: update the agreement, record signed master agreements on the
 * customer, and mark the deal Signed once every agreement in its pack is signed — that is the moment
 * the deal starts counting towards Overhead Coverage (brief §6.1).
 */
export async function applyContractEvent(e: WebhookPayload): Promise<{ applied: boolean; note: string }> {
  const da = await prisma.dealAgreement.findFirst({ where: { draftsmithContractId: e.contractId }, include: { template: true, deal: true } });
  if (!da) return applyResellerContractEvent(e);
  const status = STATUS[e.event];
  await prisma.dealAgreement.update({ where: { id: da.id }, data: { status } });
  await prisma.draftSmithSync.updateMany({ where: { draftsmithContractId: e.contractId }, data: { lastWebhookEvent: e.event } });

  if (status === 'signed' && ['msa', 'reseller_supply'].includes(da.template.type) && !(await prisma.partyAgreement.findFirst({ where: { draftsmithContractId: e.contractId } }))) {
    await prisma.partyAgreement.create({
      data: { customerId: da.deal.customerId, resellerId: da.deal.resellerId, templateType: da.template.type, draftsmithContractId: e.contractId, signedAt: new Date(e.occurredAt), status: 'signed' },
    });
  }

  let note = `${da.template.name}: ${status}`;
  if (status === 'signed') {
    const pack = await prisma.dealAgreement.findMany({ where: { dealId: da.dealId, dealVersion: da.dealVersion } });
    if (pack.every((p) => p.status === 'signed') && da.deal.stage !== 'SIGNED') {
      await prisma.deal.update({
        where: { id: da.dealId },
        data: { stage: 'SIGNED', stageChangedAt: new Date(), contractStartDate: da.deal.contractStartDate ?? new Date(e.occurredAt), stageHistory: { create: { fromStage: da.deal.stage, toStage: 'SIGNED', changedBy: 'system:draftsmith' } } },
      });
      note += ' — every agreement signed, deal marked Signed';
    }
  }
  if (status === 'expired' && da.deal.stage === 'SENT_TO_DRAFTSMITH') {
    await prisma.deal.update({ where: { id: da.dealId }, data: { stage: 'LAPSED', stageChangedAt: new Date(), stageHistory: { create: { fromStage: da.deal.stage, toStage: 'LAPSED', changedBy: 'system:draftsmith' } } } });
    note += ' — deal marked Lapsed';
  }
  await audit({ actorLabel: 'DraftSmith', action: 'draftsmith.event', entityType: 'Deal', entityId: da.dealId, summary: `${da.deal.reference}: ${note}`, after: e });
  return { applied: true, note };
}

/**
 * Reseller agreements (brief §9.2): the signed contract is stored on the reseller's profile, status
 * follows DraftSmith, and a signed agreement is recorded so the reseller's deals get order schedules
 * rather than a duplicate reseller agreement. A prospect becomes Active when it signs.
 */
async function applyResellerContractEvent(e: WebhookPayload): Promise<{ applied: boolean; note: string }> {
  const doc = await prisma.resellerDocument.findFirst({ where: { draftsmithContractId: e.contractId }, include: { reseller: true } });
  if (!doc) return { applied: false, note: `No agreement with contract ${e.contractId}` };
  const status = STATUS[e.event];
  await prisma.resellerDocument.update({ where: { id: doc.id }, data: { status } });
  let note = `${doc.fileName}: ${status}`;
  if (status === 'signed') {
    const signedAt = new Date(e.occurredAt);
    const already = await prisma.partyAgreement.findFirst({ where: { draftsmithContractId: e.contractId } });
    if (!already) await prisma.partyAgreement.create({ data: { resellerId: doc.resellerId, templateType: 'reseller_supply', draftsmithContractId: e.contractId, signedAt, expiresAt: doc.reseller.agreementEnd, status: 'signed' } });
    await prisma.reseller.update({ where: { id: doc.resellerId }, data: { agreementStart: doc.reseller.agreementStart ?? signedAt, ...(doc.reseller.status === 'PROSPECT' ? { status: 'ACTIVE' } : {}) } });
    if (doc.reseller.status === 'PROSPECT') note += ' — reseller now Active';
  }
  await audit({ actorLabel: 'DraftSmith', action: 'draftsmith.event', entityType: 'Reseller', entityId: doc.resellerId, summary: `${doc.reseller.tradingName ?? doc.reseller.registeredName}: ${note}`, after: e });
  return { applied: true, note };
}
