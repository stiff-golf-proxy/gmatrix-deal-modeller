'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { appUrl, sendEmail } from '@/lib/email';
import { evaluateApproval } from '@/lib/deals/approval';
import { canEditDeal, loadDeal, scenarioToDraft } from '@/lib/deals/repo';
import { requirePermission, requireUser } from '@/lib/session';

type Result = { ok: true; message: string } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });

/**
 * Submit the deal's selected scenario (brief §3). Within all limits → Approved straight away.
 * Breaches a limit → a pending Approval for Management, and the deal waits in Awaiting approval.
 * Either way the version is issued, so any later edit starts a new version and withdraws approval.
 */
export async function submitForApproval(dealId: string, note?: string): Promise<Result> {
  try {
    const user = await requireUser();
    const deal = await loadDeal(dealId);
    if (!deal || !canEditDeal(user, deal)) throw new Error('This deal can’t be submitted.');
    if (deal.stage === 'AWAITING_APPROVAL') throw new Error('This deal is already waiting for approval.');
    if (deal.stage === 'APPROVED') throw new Error('This version is already approved.');
    const selected = deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
    const check = await evaluateApproval(selected ? scenarioToDraft(selected) : undefined);
    if (check.error) throw new Error(check.error);
    const now = new Date();
    const reasons = check.reasons as unknown as Prisma.InputJsonValue;

    if (!check.required) {
      await prisma.$transaction([
        prisma.approval.create({ data: { dealId, dealVersion: deal.version, status: 'APPROVED', reasons: [], requestedBy: user.id, decidedAt: now, comment: 'Within all approval limits — approved automatically.' } }),
        prisma.deal.update({ where: { id: dealId }, data: { stage: 'APPROVED', stageChangedAt: now, versionLockedAt: deal.versionLockedAt ?? now, stageHistory: { create: { fromStage: deal.stage, toStage: 'APPROVED', changedBy: user.id } } } }),
      ]);
      await audit({ actorId: user.id, actorLabel: user.email, action: 'approval.auto_approved', entityType: 'Deal', entityId: dealId, summary: `${deal.reference} v${deal.version} is within all limits — approved automatically` });
      revalidatePath(`/deals/${dealId}`);
      return { ok: true, message: 'Within all limits, so no approval is needed. The deal is approved.' };
    }

    const approval = await prisma.$transaction(async (tx) => {
      const a = await tx.approval.create({ data: { dealId, dealVersion: deal.version, status: 'PENDING', reasons, requestedBy: user.id, comment: note?.trim() || null } });
      await tx.deal.update({ where: { id: dealId }, data: { stage: 'AWAITING_APPROVAL', stageChangedAt: now, versionLockedAt: deal.versionLockedAt ?? now, stageHistory: { create: { fromStage: deal.stage, toStage: 'AWAITING_APPROVAL', changedBy: user.id } } } });
      return a;
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'approval.requested', entityType: 'Deal', entityId: dealId, summary: `Requested approval for ${deal.reference} v${deal.version}: ${check.reasons.map((r) => ({ MARGIN_FLOOR: 'margin below floor', PEAK_CASH: 'peak cash over limit', TCV_THRESHOLD: 'contract value over threshold' })[r.rule]).join(', ')}`, after: { approvalId: approval.id, reasons: check.reasons } });

    // Tell the approvers, Admin and Management (best effort — the request stands even if email fails).
    const managers = await prisma.user.findMany({ where: { role: { in: ['ADMIN', 'MANAGEMENT'] }, active: true, id: { not: user.id } }, select: { email: true, name: true } });
    const customer = deal.customer?.companyName ?? deal.reseller?.registeredName ?? 'a customer';
    await Promise.allSettled(
      managers.map((m) =>
        sendEmail({
          to: m.email,
          subject: `Approval needed: ${customer} (${deal.reference})`,
          text: `Hi ${m.name},\n\n${user.name} has asked for approval of ${deal.reference} for ${customer}.\n\n${check.reasons.map((r) => `• ${r.message}`).join('\n')}\n\nReview it here: ${appUrl(`/deals/${dealId}`)}\n`,
        }),
      ),
    );
    revalidatePath(`/deals/${dealId}`);
    revalidatePath('/approvals');
    return { ok: true, message: 'Sent to Management for approval.' };
  } catch (e) {
    return fail(e);
  }
}

const decisionSchema = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), comment: z.string().trim().max(1000) });

/** Management decides. Rejections need a comment; nobody approves their own deal. */
export async function decideApproval(approvalId: string, input: z.input<typeof decisionSchema>): Promise<Result> {
  try {
    const user = await requirePermission('deals.approve');
    const { decision, comment } = decisionSchema.parse(input);
    if (decision === 'REJECTED' && !comment) throw new Error('Add a short comment so the owner knows what to change.');
    const a = await prisma.approval.findUnique({ where: { id: approvalId }, include: { deal: { include: { owner: { select: { email: true, name: true } }, customer: { select: { companyName: true } } } } } });
    if (!a || a.status !== 'PENDING') throw new Error('This approval has already been decided or withdrawn.');
    if (a.deal.ownerId === user.id || a.requestedBy === user.id) throw new Error('You can’t approve a deal you own or submitted. Ask another member of Management.');
    // Nor one whose current version you edited: the approver must be independent of the terms.
    const versionStart = (await prisma.auditLog.findFirst({ where: { action: 'deal.versioned', entityId: a.dealId }, orderBy: { at: 'desc' }, select: { at: true } }))?.at ?? a.deal.createdAt;
    const scenarioIds = (await prisma.dealScenario.findMany({ where: { dealId: a.dealId }, select: { id: true } })).map((x) => x.id);
    const edited = await prisma.auditLog.findFirst({ where: { actorId: user.id, at: { gte: versionStart }, action: { in: ['scenario.updated', 'scenario.created', 'scenario.deleted', 'deal.cloned'] }, entityId: { in: [a.dealId, ...scenarioIds] } } });
    if (edited) throw new Error('You edited this version of the deal, so another member of Management must approve it.');
    if (a.dealVersion !== a.deal.version) throw new Error('The deal has changed since this was submitted.');
    const now = new Date();
    const claimed = await prisma.approval.updateMany({ where: { id: approvalId, status: 'PENDING' }, data: { status: decision, decidedById: user.id, decidedAt: now, comment: comment || a.comment } });
    if (claimed.count === 0) throw new Error('This approval has already been decided.');
    const toStage = decision === 'APPROVED' ? 'APPROVED' : 'NEGOTIATION';
    await prisma.deal.update({ where: { id: a.dealId }, data: { stage: toStage, stageChangedAt: now, stageHistory: { create: { fromStage: a.deal.stage, toStage, changedBy: user.id } } } });
    await audit({
      actorId: user.id,
      actorLabel: user.email,
      action: decision === 'APPROVED' ? 'approval.approved' : 'approval.rejected',
      entityType: 'Deal',
      entityId: a.dealId,
      summary: `${decision === 'APPROVED' ? 'Approved' : 'Rejected'} ${a.deal.reference} v${a.dealVersion}${comment ? `: ${comment}` : ''}`,
    });
    await sendEmail({
      to: a.deal.owner.email,
      subject: `${decision === 'APPROVED' ? 'Approved' : 'Not approved'}: ${a.deal.customer?.companyName ?? a.deal.reference}`,
      text: `Hi ${a.deal.owner.name},\n\n${user.name} ${decision === 'APPROVED' ? 'approved' : 'did not approve'} ${a.deal.reference}.${comment ? `\n\n“${comment}”` : ''}\n\n${appUrl(`/deals/${a.dealId}`)}\n`,
    }).catch(() => undefined);
    revalidatePath(`/deals/${a.dealId}`);
    revalidatePath('/approvals');
    return { ok: true, message: decision === 'APPROVED' ? 'Approved.' : 'Sent back to the owner.' };
  } catch (e) {
    return fail(e);
  }
}

/** The owner withdraws a pending request (e.g. to change the deal first). */
export async function withdrawApproval(dealId: string): Promise<Result> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal || !(deal.ownerId === user.id || can(user.role, 'deals.viewAll'))) throw new Error('Not allowed.');
    const r = await prisma.approval.updateMany({ where: { dealId, status: 'PENDING' }, data: { status: 'WITHDRAWN', decidedAt: new Date(), comment: 'Withdrawn by the owner.' } });
    if (r.count === 0) throw new Error('There’s no pending approval to withdraw.');
    await prisma.deal.update({ where: { id: dealId }, data: { stage: 'NEGOTIATION', stageChangedAt: new Date(), stageHistory: { create: { fromStage: deal.stage, toStage: 'NEGOTIATION', changedBy: user.id } } } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'approval.withdrawn', entityType: 'Deal', entityId: dealId, summary: `Withdrew the approval request for ${deal.reference}` });
    revalidatePath(`/deals/${dealId}`);
    revalidatePath('/approvals');
    return { ok: true, message: 'Request withdrawn.' };
  } catch (e) {
    return fail(e);
  }
}
