'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { deleteScenario, saveScenario, selectScenario, updateDealStage } from '@/app/actions/deals';
import { updatePipelineDetails } from '@/app/actions/pipeline';
import { readStored } from '@/lib/advisor/runtime';
import type { UiMessage } from '@/lib/advisor/types';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import type { ScenarioDraft } from '@/lib/deals/scenario';
import { requirePermission, requireUser } from '@/lib/session';
import { getSetting, setSetting } from '@/lib/settings';

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? 'Check the values.') : e instanceof Error ? e.message : 'Something went wrong.' });

export async function listConversations(dealId?: string): Promise<Result<{ id: string; title: string; updatedAt: string; dealId: string | null }[]>> {
  try {
    const user = await requireUser();
    const rows = await prisma.advisorConversation.findMany({ where: { userId: user.id, ...(dealId ? { dealId } : {}) }, orderBy: { updatedAt: 'desc' }, take: 30, select: { id: true, title: true, updatedAt: true, dealId: true } });
    return { ok: true, data: rows.map((r) => ({ id: r.id, title: r.title ?? 'Conversation', updatedAt: r.updatedAt.toISOString(), dealId: r.dealId })) };
  } catch (e) {
    return fail(e);
  }
}

export async function loadConversation(id: string): Promise<Result<{ id: string; title: string; messages: UiMessage[]; undone: string[]; answered: Record<string, string> }>> {
  try {
    const user = await requireUser();
    const c = await prisma.advisorConversation.findFirst({ where: { id, userId: user.id }, include: { actions: { select: { id: true, status: true } } } });
    if (!c) return { ok: false, error: 'Conversation not found.' };
    return { ok: true, data: { id: c.id, title: c.title ?? 'Conversation', messages: readStored(c.messages).ui, undone: c.actions.filter((a) => a.status === 'undone').map((a) => a.id), answered: Object.fromEntries(c.actions.filter((a) => a.status === 'confirmed' || a.status === 'cancelled').map((a) => [a.id, a.status])) } };
  } catch (e) {
    return fail(e);
  }
}

type UndoStep = { kind: 'scenario'; dealId: string; before: ScenarioDraft } | { kind: 'remove_scenario'; dealId: string; scenarioId: string } | { kind: 'select'; dealId: string; scenarioId: string } | { kind: 'stage'; dealId: string; stage: 'LEAD' | 'QUALIFIED' | 'MODELLING' | 'PROPOSED' | 'NEGOTIATION' } | { kind: 'pipeline'; dealId: string; details: { expectedCloseDate: string | null; probabilityPct: number | null; nextAction: string | null; nextActionDue: string | null } } | { kind: 'group'; steps: UndoStep[] };

async function applyUndo(step: UndoStep): Promise<string | null> {
  if (step.kind === 'group') {
    for (const s of [...step.steps].reverse()) {
      const err = await applyUndo(s);
      if (err) return err;
    }
    return null;
  }
  const r =
    step.kind === 'scenario'
      ? await saveScenario(step.dealId, step.before)
      : step.kind === 'remove_scenario'
        ? await deleteScenario(step.dealId, step.scenarioId)
        : step.kind === 'select'
          ? await selectScenario(step.dealId, step.scenarioId)
          : step.kind === 'stage'
            ? await updateDealStage(step.dealId, { stage: step.stage })
            : await updatePipelineDetails(step.dealId, step.details);
  return r.ok ? null : r.error;
}

/**
 * Undo advisor changes (brief §11.2): one change, or every change in a reply as a group, newest first.
 * Runs through the same actions as a manual edit, as the user — not tagged as the advisor.
 */
export async function undoAdvisor(input: { actionId?: string; conversationId?: string; turnId?: string }): Promise<Result<{ undone: string[]; dealIds: string[] }>> {
  try {
    const user = await requireUser();
    if (!input.actionId && !(input.conversationId && input.turnId)) return { ok: false, error: 'Say which change to undo.' };
    const actions = await prisma.advisorAction.findMany({
      where: { userId: user.id, status: 'applied', undo: { not: undefined }, ...(input.actionId ? { id: input.actionId } : { conversationId: input.conversationId, turnId: input.turnId }) },
      orderBy: { createdAt: 'desc' },
    });
    const todo = actions.filter((a) => a.undo !== null);
    if (!todo.length) return { ok: false, error: 'Nothing to undo.' };
    const undone: string[] = [];
    for (const a of todo) {
      const err = await applyUndo(a.undo as unknown as UndoStep);
      if (err) return { ok: false, error: undone.length ? `Undid ${undone.length} change(s), then stopped: ${err}` : `Couldn’t undo: ${err}` };
      await prisma.advisorAction.update({ where: { id: a.id }, data: { status: 'undone' } });
      undone.push(a.id);
      await audit({ actorId: user.id, actorLabel: user.email, action: 'advisor.undo', entityType: 'Deal', entityId: a.dealId ?? undefined, summary: `Undid advisor change: ${a.summary}`, viaAdvisor: false });
    }
    const dealIds = [...new Set(todo.map((a) => a.dealId).filter((x): x is string => !!x))];
    for (const d of dealIds) revalidatePath(`/deals/${d}`);
    return { ok: true, data: { undone, dealIds } };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Settings → AI Advisor (Admin) ─────────────

const settingsSchema = z.object({ model: z.enum(['claude-sonnet-5-5', 'claude-opus-5-5']), monthlyBudgetZar: z.number().min(0).max(10_000_000), usdToZar: z.number().min(1).max(100), businessContext: z.string().trim().min(20, 'Give the advisor some business context.').max(6000), enabled: z.boolean() });

export async function saveAdvisorSettings(input: z.input<typeof settingsSchema>): Promise<Result> {
  try {
    const user = await requirePermission('settings.edit');
    const v = settingsSchema.parse(input);
    const before = await getSetting('advisor');
    await setSetting('advisor', v, user.id);
    await audit({ actorId: user.id, actorLabel: user.email, action: 'settings.advisor', entityType: 'Setting', entityId: 'advisor', summary: 'Updated AI Advisor settings', before, after: v });
    revalidatePath('/settings/advisor');
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}
