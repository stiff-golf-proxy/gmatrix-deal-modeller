import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { can } from '@/lib/auth/permissions';
import { selectedMrr } from '@/lib/customers';
import { prisma } from '@/lib/db';
import { formatRand } from '@/lib/format';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Approvals' };

export default async function ApprovalsPage() {
  const user = await requireUser();
  if (!can(user.role, 'deals.approve') && !can(user.role, 'deals.viewAll')) notFound();
  const [pending, recent] = await Promise.all([
    prisma.approval.findMany({
      where: { status: 'PENDING' },
      orderBy: { requestedAt: 'asc' },
      include: { deal: { include: { customer: { select: { companyName: true } }, owner: { select: { name: true } }, scenarios: { select: { selected: true, results: true } } } } },
    }),
    prisma.approval.findMany({
      where: { status: { in: ['APPROVED', 'REJECTED'] }, decidedById: { not: null } },
      orderBy: { decidedAt: 'desc' },
      take: 10,
      include: { deal: { select: { id: true, reference: true, customer: { select: { companyName: true } } } }, decidedBy: { select: { name: true } } },
    }),
  ]);
  return (
    <>
      <PageHeader width="max-w-4xl" title="Approvals" subtitle={pending.length ? `${pending.length} waiting` : 'Nothing waiting'} />
      <div className="mx-auto max-w-4xl space-y-8 pb-12">
        {pending.length === 0 ? (
          <div className="rounded-[var(--radius-card)] bg-surface shadow-card">
            <EmptyState icon={ShieldCheck} title="All clear" message="Deals that break an approval rule will appear here for a decision." />
          </div>
        ) : (
          <ul className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {pending.map((a) => {
              const reasons = a.reasons as { rule: string; message: string }[];
              const s = a.deal.scenarios.find((x) => x.selected) ?? a.deal.scenarios[0];
              const tcv = ((s?.results as { tcv?: number } | null)?.tcv ?? 0) as number;
              const days = Math.floor((Date.now() - a.requestedAt.getTime()) / 86_400_000);
              return (
                <li key={a.id}>
                  <Link href={`/deals/${a.dealId}`} className="flex items-center gap-4 px-4 py-3 hover:bg-surface-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium">{a.deal.customer?.companyName ?? a.deal.title}</span>
                      <span className="block truncate text-footnote text-label-2">
                        {a.deal.reference} v{a.dealVersion} · {a.deal.owner.name} · {days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`}
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-1">
                        {reasons.map((r) => (
                          <Badge key={r.rule} tone="caution">
                            {r.rule === 'MARGIN_FLOOR' ? 'Margin below floor' : r.rule === 'PEAK_CASH' ? 'Peak cash over limit' : 'Contract value over threshold'}
                          </Badge>
                        ))}
                      </span>
                    </span>
                    <span className="num shrink-0 text-right text-subhead">
                      {formatRand(selectedMrr(a.deal.scenarios))}
                      <span className="block text-caption text-label-2">/ month · TCV {formatRand(tcv)}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-label-3" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {recent.length ? (
          <section className="space-y-1.5">
            <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Recently decided</h2>
            <ul className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
              {recent.map((a) => (
                <li key={a.id}>
                  <Link href={`/deals/${a.deal.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                    <Badge tone={a.status === 'APPROVED' ? 'positive' : 'negative'}>{a.status === 'APPROVED' ? 'Approved' : 'Sent back'}</Badge>
                    <span className="min-w-0 flex-1 truncate text-subhead">
                      {a.deal.customer?.companyName ?? a.deal.reference} · {a.deal.reference} v{a.dealVersion}
                    </span>
                    <span className="shrink-0 text-footnote text-label-2">
                      {a.decidedBy?.name} · {a.decidedAt?.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}
