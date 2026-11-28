'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { getSetting, setSetting } from '@/lib/settings';

type Result = { ok: true; message: string } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? 'Check the values.') : e instanceof Error ? e.message : 'Something went wrong.' });
const done = (message: string): Result => {
  revalidatePath('/');
  revalidatePath('/settings/overheads');
  return { ok: true, message };
};

const month = z.string().regex(/^\d{4}-\d{2}$/, 'Choose a month.');
const lineSchema = z.object({ label: z.string().trim().min(1, 'Give the line a label.').max(80), monthlyAmount: z.number().finite().min(0, 'Amounts can’t be negative.'), from: month, to: month.nullable() });
const firstOf = (m: string) => new Date(`${m}-01T00:00:00Z`);

export async function saveOverheadLine(id: string | null, input: z.input<typeof lineSchema>): Promise<Result> {
  try {
    const user = await requirePermission('overheads.edit');
    const v = lineSchema.parse(input);
    if (v.to && v.to < v.from) return { ok: false, error: 'The end month is before the start month.' };
    const data = { label: v.label, monthlyAmount: v.monthlyAmount, effectiveFrom: firstOf(v.from), effectiveTo: v.to ? firstOf(v.to) : null };
    const before = id ? await prisma.overheadLine.findUnique({ where: { id } }) : null;
    const row = id ? await prisma.overheadLine.update({ where: { id }, data }) : await prisma.overheadLine.create({ data });
    await audit({ actorId: user.id, actorLabel: user.email, action: id ? 'overheads.updated' : 'overheads.created', entityType: 'OverheadLine', entityId: row.id, summary: `${id ? 'Updated' : 'Added'} overhead “${v.label}”: R ${v.monthlyAmount.toLocaleString('en-ZA')} a month from ${v.from}${v.to ? ` to ${v.to}` : ''}`, before, after: data });
    return done('Saved.');
  } catch (e) {
    return fail(e);
  }
}

/** Overheads are never deleted (history matters for the trend); a line is ended at a month instead. */
export async function endOverheadLine(id: string, to: string): Promise<Result> {
  try {
    const user = await requirePermission('overheads.edit');
    month.parse(to);
    const row = await prisma.overheadLine.update({ where: { id }, data: { effectiveTo: firstOf(to) } });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'overheads.ended', entityType: 'OverheadLine', entityId: id, summary: `Ended overhead “${row.label}” after ${to}` });
    return done('Ended.');
  } catch (e) {
    return fail(e);
  }
}

const openingSchema = z.object({ monthlyContribution: z.number().finite().min(0), asAt: month, status: z.enum(['ESTIMATE', 'CONFIRMED']), basisNote: z.string().trim().max(300) });

export async function saveOpeningBook(input: z.input<typeof openingSchema>): Promise<Result> {
  try {
    const user = await requirePermission('overheads.edit');
    const v = openingSchema.parse(input);
    const existing = await prisma.openingAnnuityBook.findFirst({ orderBy: { updatedAt: 'desc' } });
    const data = { monthlyContribution: v.monthlyContribution, asAt: firstOf(v.asAt), status: v.status, basisNote: v.basisNote || null };
    if (existing) await prisma.openingAnnuityBook.update({ where: { id: existing.id }, data });
    else await prisma.openingAnnuityBook.create({ data });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'overheads.opening_book', entityType: 'OpeningAnnuityBook', summary: `Opening annuity book set to R ${v.monthlyContribution.toLocaleString('en-ZA')} a month (${v.status.toLowerCase()}) from ${v.asAt}`, before: existing, after: data });
    return done(v.status === 'CONFIRMED' ? 'Saved and confirmed.' : 'Saved as an estimate.');
  } catch (e) {
    return fail(e);
  }
}

export async function saveCoverageTarget(target: string | null): Promise<Result> {
  try {
    const user = await requirePermission('overheads.edit');
    if (target) month.parse(target);
    const before = await getSetting('coverage');
    await setSetting('coverage', { targetDate: target ? `${target}-01` : null }, user.id);
    await audit({ actorId: user.id, actorLabel: user.email, action: 'overheads.target', entityType: 'Setting', entityId: 'coverage', summary: target ? `Coverage target set to ${target}` : 'Coverage target cleared', before, after: { targetDate: target } });
    return done('Saved.');
  } catch (e) {
    return fail(e);
  }
}
