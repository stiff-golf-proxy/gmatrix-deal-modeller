import type { Prisma, PrismaClient } from '@prisma/client';
import { parseProgramme, runProgramme } from './index';
import { pipelineEstimates } from './estimates';
import type { OpportunityRecord } from './fixtures';

/**
 * Load opportunities with their programme into the deal library. Idempotent on `record.key`: the
 * deal carries "[import:<key>]" at the start of its notes, so a second run updates the same deal
 * (programme, stage, estimates) instead of adding another. Customers are matched by name.
 * The deal is owned by the first active Admin unless `ownerEmail` names someone else. Naming an
 * owner also hands deals that were imported earlier to that person. With `newOnly`, deals that are
 * already in keep their contents (only a named owner takes them over) and missing ones are created.
 */
export async function importOpportunities(db: PrismaClient, records: OpportunityRecord[], opts: { ownerEmail?: string; actorLabel?: string; newOnly?: boolean } = {}) {
  const owner = opts.ownerEmail
    ? await db.user.findFirst({ where: { email: { equals: opts.ownerEmail, mode: 'insensitive' }, active: true } })
    : await db.user.findFirst({ where: { role: 'ADMIN', active: true }, orderBy: { createdAt: 'asc' } });
  if (!owner) throw new Error(opts.ownerEmail ? `No active user with the email ${opts.ownerEmail}.` : 'No active Admin to own the imported deals.');

  const out: { key: string; reference: string; created: boolean; skipped?: boolean; ownerChanged?: boolean; customerCreated: boolean }[] = [];
  for (const rec of records) {
    const programme = parseProgramme(rec.programme);
    const est = pipelineEstimates(runProgramme(programme));
    const mark = `[import:${rec.key}]`;
    if (opts.newOnly) {
      const already = await db.deal.findFirst({ where: { notes: { startsWith: mark }, isCurrentVersion: true }, select: { id: true, reference: true, ownerId: true, rootDealId: true } });
      if (already) {
        // Only ownership moves, and only when an owner is named: the deal's contents stay as edited.
        const ownerChanged = Boolean(opts.ownerEmail && already.ownerId !== owner.id);
        if (ownerChanged) {
          const root = already.rootDealId ?? already.id;
          await db.deal.updateMany({ where: { OR: [{ id: already.id }, { id: root }, { rootDealId: root }] }, data: { ownerId: owner.id } });
          await db.auditLog.create({ data: { actorLabel: opts.actorLabel ?? 'data import', action: 'deal.owner_changed', entityType: 'Deal', entityId: already.id, summary: `${already.reference} now owned by ${owner.email}` } });
        }
        out.push({ key: rec.key, reference: already.reference, created: false, skipped: true, ownerChanged, customerCreated: false });
        continue;
      }
    }

    let customer = await db.customer.findFirst({ where: { companyName: { equals: rec.customer.companyName, mode: 'insensitive' } } });
    const customerCreated = !customer;
    if (!customer) customer = await db.customer.create({ data: rec.customer });
    else {
      // Fill gaps only: never overwrite details someone has edited in the app.
      const fill = Object.fromEntries(Object.entries(rec.customer).filter(([k, v]) => v && !(customer as Record<string, unknown>)[k]));
      if (Object.keys(fill).length) customer = await db.customer.update({ where: { id: customer.id }, data: fill });
    }

    const d = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);
    const data = {
      title: rec.deal.title,
      customerId: customer.id,
      endUserReference: rec.deal.endUserReference ?? null,
      expectedCloseDate: d(rec.deal.expectedCloseDate),
      nextAction: rec.deal.nextAction,
      notes: `${mark} ${rec.deal.reference}. ${rec.deal.notes}`,
      programme: programme as unknown as Prisma.InputJsonValue,
      ...est,
    };
    const existing = await db.deal.findFirst({ where: { notes: { startsWith: mark }, isCurrentVersion: true } });
    let id: string;
    let reference: string;
    if (existing) {
      // An explicitly named owner takes over earlier imports; without one, ownership is left alone.
      const reassign = opts.ownerEmail && existing.ownerId !== owner.id;
      await db.deal.update({ where: { id: existing.id }, data: reassign ? { ...data, ownerId: owner.id } : data });
      if (reassign) await db.auditLog.create({ data: { actorLabel: opts.actorLabel ?? 'data import', action: 'deal.owner_changed', entityType: 'Deal', entityId: existing.id, summary: `${existing.reference} now owned by ${owner.email}` } });
      id = existing.id;
      reference = existing.reference;
    } else {
      reference = await nextReference(db);
      const created = await db.deal.create({
        data: {
          ...data,
          reference,
          ownerId: owner.id,
          stage: rec.deal.stage,
          stageChangedAt: d(rec.deal.stageChangedAt)!,
          stageHistory: { create: { toStage: rec.deal.stage, changedBy: 'import', changedAt: d(rec.deal.stageChangedAt)! } },
        },
      });
      id = created.id;
    }
    await db.auditLog.create({
      data: {
        actorLabel: opts.actorLabel ?? 'data import',
        action: existing ? 'programme.updated' : 'programme.imported',
        entityType: 'Deal',
        entityId: id,
        summary: `${existing ? 'Updated' : 'Imported'} ${reference} — ${rec.customer.companyName}: ${rec.deal.title} (programme from ${programme.sources.length} document${programme.sources.length === 1 ? '' : 's'})`,
      },
    });
    out.push({ key: rec.key, reference, created: !existing, customerCreated });
  }
  return out;
}

async function nextReference(db: PrismaClient) {
  const year = new Date().getFullYear();
  const last = await db.deal.findFirst({ where: { reference: { startsWith: `GM-${year}-` } }, orderBy: { reference: 'desc' }, select: { reference: true } });
  const n = last ? Number(last.reference.split('-')[2]) + 1 : 1;
  return `GM-${year}-${String(Number.isFinite(n) ? n : 1).padStart(4, '0')}`;
}
