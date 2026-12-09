'use server';

import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { requirePermission, requireUser } from '@/lib/session';
import { allocationSchema, type Allocation } from '@/lib/strategy/segments';

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? 'Some inputs are invalid.') : e instanceof Error ? e.message : 'Something went wrong.' });
const name = z.string().trim().min(2, 'Give it a name.').max(80);

function refresh() {
  revalidatePath('/strategy/regional');
  revalidatePath('/pipeline');
}

/** Add a pillar (no parent) or a sub-set under a pillar, at the end of its list. */
export async function addSegment(input: { name: string; parentId?: string | null; description?: string | null }): Promise<Result<{ id: string }>> {
  try {
    const user = await requirePermission('strategy.edit');
    const n = name.parse(input.name);
    const parentId = input.parentId ?? null;
    if (parentId) {
      const parent = await prisma.strategySegment.findUnique({ where: { id: parentId } });
      if (!parent || parent.parentId) throw new Error('Sub-sets go under a pillar.');
    }
    const last = await prisma.strategySegment.findFirst({ where: { parentId }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
    const s = await prisma.strategySegment.create({ data: { name: n, parentId, description: input.description?.trim() || null, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'strategy.segment_added', entityType: 'StrategySegment', entityId: s.id, summary: `Added ${parentId ? 'sub-set' : 'pillar'} “${n}”` });
    refresh();
    return { ok: true, data: { id: s.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateSegment(id: string, input: { name?: string; description?: string | null }): Promise<Result> {
  try {
    const user = await requirePermission('strategy.edit');
    const before = await prisma.strategySegment.findUniqueOrThrow({ where: { id } });
    const data = { ...(input.name !== undefined ? { name: name.parse(input.name) } : {}), ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}) };
    await prisma.strategySegment.update({ where: { id }, data });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'strategy.segment_updated', entityType: 'StrategySegment', entityId: id, summary: `Updated “${before.name}”`, before: { name: before.name, description: before.description }, after: data });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Archive (or restore). Deals that name it keep their allocation; it just stops being offered. */
export async function setSegmentArchived(id: string, archived: boolean): Promise<Result> {
  try {
    const user = await requirePermission('strategy.edit');
    const s = await prisma.strategySegment.update({ where: { id }, data: { archived } });
    await audit({ actorId: user.id, actorLabel: user.email, action: archived ? 'strategy.segment_archived' : 'strategy.segment_restored', entityType: 'StrategySegment', entityId: id, summary: `${archived ? 'Archived' : 'Restored'} “${s.name}”` });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Move a pillar or sub-set one place up or down among its siblings. */
export async function moveSegment(id: string, direction: -1 | 1): Promise<Result> {
  try {
    await requirePermission('strategy.edit');
    const s = await prisma.strategySegment.findUniqueOrThrow({ where: { id } });
    const siblings = await prisma.strategySegment.findMany({ where: { parentId: s.parentId }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    const i = siblings.findIndex((x) => x.id === id);
    const j = i + direction;
    if (j < 0 || j >= siblings.length) return { ok: true, data: null };
    [siblings[i], siblings[j]] = [siblings[j]!, siblings[i]!];
    await prisma.$transaction(siblings.map((x, k) => prisma.strategySegment.update({ where: { id: x.id }, data: { sortOrder: k } })));
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/**
 * A deal's strategy allocation. Like the pipeline details it is classification, not pricing, so it
 * saves on the current version without starting a new one. The owner or a manager may change it.
 */
export async function saveAllocation(dealId: string, allocation: Allocation | null): Promise<Result> {
  try {
    const user = await requireUser();
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal || !deal.isCurrentVersion || (deal.ownerId !== user.id && user.role === 'SALES')) throw new Error('Not allowed.');
    const parsed = allocation ? allocationSchema.parse({ ...allocation, lines: allocation.lines.filter((l) => l.pct > 0) }) : null;
    await prisma.deal.update({ where: { id: dealId }, data: { allocation: (parsed ?? null) as unknown as Prisma.InputJsonValue } });
    const recent = await prisma.auditLog.findFirst({ where: { action: 'deal.allocation_updated', entityId: dealId, actorId: user.id, at: { gt: new Date(Date.now() - 10 * 60_000) } }, orderBy: { at: 'desc' } });
    if (recent) await prisma.auditLog.update({ where: { id: recent.id }, data: { after: parsed ?? undefined, at: new Date() } });
    else await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.allocation_updated', entityType: 'Deal', entityId: dealId, summary: `Updated the strategy allocation on ${deal.reference}`, before: deal.allocation ?? undefined, after: parsed ?? undefined });
    revalidatePath('/pipeline');
    revalidatePath(`/deals/${dealId}`);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}
