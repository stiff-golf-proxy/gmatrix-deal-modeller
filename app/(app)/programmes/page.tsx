import { PageHeader } from '@/components/shell/PageHeader';
import { PortfolioView, type PortfolioRow } from '@/components/programme/PortfolioView';
import { Layers } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { parseProgramme, runProgramme, summarise } from '@/lib/programme';
import { requireUser } from '@/lib/session';
import { STAGE_LABEL } from '@/lib/stages';

export const metadata = { title: 'Opportunities' };

export default async function ProgrammesPage() {
  const user = await requireUser();
  const deals = await prisma.deal.findMany({
    where: { isCurrentVersion: true, ...(can(user.role, 'deals.viewAll') ? {} : { ownerId: user.id }) },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, reference: true, title: true, stage: true, programme: true, customer: { select: { companyName: true } }, reseller: { select: { registeredName: true } } },
  });
  const rows: PortfolioRow[] = [];
  for (const d of deals) {
    if (!d.programme) continue;
    try {
      const p = parseProgramme(d.programme);
      const r = runProgramme(p);
      rows.push({ id: d.id, reference: d.reference, title: d.title, customer: d.customer?.companyName ?? d.reseller?.registeredName ?? 'No customer', stageLabel: STAGE_LABEL[d.stage], archetype: p.archetype, headline: p.headline, summary: summarise(r), cumulative: r.cumulative });
    } catch {
      // A model that no longer parses is shown on its own page, not here.
    }
  }
  return (
    <>
      <PageHeader width="max-w-7xl" title="Opportunities" subtitle={`${rows.length} multi-part ${rows.length === 1 ? 'deal' : 'deals'} modelled on a rollout timeline`} />
      <div className="mx-auto max-w-7xl pb-12">
        {rows.length ? <PortfolioView rows={rows} /> : <EmptyState icon={Layers} title="No opportunity models yet" message="Open a deal and choose Opportunity model to lay one out." />}
      </div>
    </>
  );
}
