'use server';

import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { canEditDeal, ensureDraftVersion, loadDeal, scenarioToDraft } from '@/lib/deals/repo';
import { newOptionsModel, optionsModelSchema, type OptionsModel } from '@/lib/deals/options';
import { requireUser } from '@/lib/session';

type Result<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' });

async function editable(dealId: string) {
  const user = await requireUser();
  const deal = await prisma.deal.findUnique({ where: { id: dealId } });
  if (!deal) throw new Error('Deal not found.');
  if (!canEditDeal(user, deal)) throw new Error('This deal can’t be edited — it’s locked or belongs to someone else.');
  const v = await prisma.$transaction((tx) => ensureDraftVersion(dealId, tx));
  if (v.versioned) await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.versioned', entityType: 'Deal', entityId: dealId, summary: `Started version ${v.version} of ${deal.reference}; version ${v.version - 1} archived read-only` });
  return { user, deal };
}

/** Autosave the options model. One audit row per user per deal per 10 minutes, kept up to date. */
export async function saveOptionsModel(dealId: string, model: OptionsModel): Promise<Result<{ savedAt: string }>> {
  try {
    const { user, deal } = await editable(dealId);
    const parsed = optionsModelSchema.safeParse(model);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Some inputs are invalid.' };
    await prisma.deal.update({ where: { id: dealId }, data: { optionsModel: parsed.data as unknown as Prisma.InputJsonValue } });
    const after = { units: parsed.data.units, targetGpPct: parsed.data.targetGpPct, starredId: parsed.data.starredId, options: parsed.data.options.map((o) => ({ id: o.id, monthlyFee: o.monthlyFee, salePrice: o.salePrice, markupPct: o.markupPct, termMonths: o.termMonths })) };
    const recent = await prisma.auditLog.findFirst({ where: { action: 'deal.options_updated', entityId: dealId, actorId: user.id, at: { gt: new Date(Date.now() - 10 * 60_000) } }, orderBy: { at: 'desc' } });
    if (recent) await prisma.auditLog.update({ where: { id: recent.id }, data: { after, at: new Date() } });
    else await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.options_updated', entityType: 'Deal', entityId: dealId, summary: `Edited the options model on ${deal.reference}`, after });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true, data: { savedAt: new Date().toISOString() } };
  } catch (e) {
    return fail(e);
  }
}

/** Start an options model from the deal's starred scenario: its units and average hardware cost. */
export async function startOptionsModel(dealId: string): Promise<Result> {
  try {
    const { user, deal } = await editable(dealId);
    if (deal.optionsModel) return { ok: true };
    const full = await loadDeal(dealId);
    const s = full?.scenarios.find((x) => x.selected) ?? full?.scenarios[0];
    const d = s ? scenarioToDraft(s) : null;
    const units = d ? d.lines.reduce((t, l) => t + l.quantity, 0) : 0;
    const hardwareUnit = d && units ? d.lines.reduce((t, l) => t + l.unitCost * l.quantity, 0) / units : 0;
    const model = newOptionsModel({ units: units || deal.estUnits || 100, hardwareUnit: Math.round(hardwareUnit * 100) / 100, costNote: 'Started from the deal’s scenario. Add development and the monthly cost to serve.' });
    await prisma.deal.update({ where: { id: dealId }, data: { optionsModel: model as unknown as Prisma.InputJsonValue } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.options_started', entityType: 'Deal', entityId: dealId, summary: `Started an options model on ${deal.reference}` });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
