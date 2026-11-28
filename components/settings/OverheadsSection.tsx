import { can } from '@/lib/auth/permissions';
import { monthKey } from '@/lib/coverage/engine';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { OpeningBookForm, OverheadLines, TargetForm } from './OverheadsClient';
import { SectionHeader } from './SectionHeader';

export async function OverheadsSection() {
  const me = await requirePermission('settings.view');
  const editable = can(me.role, 'overheads.edit');
  const [lines, opening, coverage] = await Promise.all([prisma.overheadLine.findMany({ orderBy: [{ effectiveTo: 'asc' }, { effectiveFrom: 'asc' }] }), prisma.openingAnnuityBook.findFirst({ orderBy: { updatedAt: 'desc' } }), getSetting('coverage')]);
  const now = monthKey(new Date());
  return (
    <div className="space-y-8">
      <SectionHeader title="Overheads" summary="What recurring income has to cover. Admin and Management can edit." />
      <OverheadLines editable={editable} currentMonth={now} lines={lines.map((l) => ({ id: l.id, label: l.label, monthlyAmount: Number(l.monthlyAmount), from: monthKey(l.effectiveFrom), to: l.effectiveTo ? monthKey(l.effectiveTo) : null }))} />
      <OpeningBookForm editable={editable} initial={{ monthlyContribution: Number(opening?.monthlyContribution ?? 0), asAt: opening ? monthKey(opening.asAt) : now, status: opening?.status ?? 'ESTIMATE', basisNote: opening?.basisNote ?? '' }} />
      <TargetForm editable={editable} initial={coverage.targetDate ? coverage.targetDate.slice(0, 7) : null} />
    </div>
  );
}
