import { DealList } from '@/components/deals/DealList';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { loadInsights } from '@/lib/insights/data';
import { getSetting } from '@/lib/settings';
import { resellerOptions } from '@/lib/resellers/options';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { SCENARIO_LABEL, STAGE_LABEL, stageTone } from '@/lib/stages';

export const metadata = { title: 'Deals' };

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ new?: string; customer?: string; reseller?: string }> }) {
  const user = await requireUser();
  const { customer, reseller } = await searchParams;
  const viewAll = can(user.role, 'deals.viewAll');
  const [insights, customers, resellers, assumptions] = await Promise.all([
    loadInsights(viewAll ? {} : { ownerId: user.id }),
    prisma.customer.findMany({ orderBy: { companyName: 'asc' }, select: { id: true, companyName: true } }),
    resellerOptions(user),
    getSetting('assumptions'),
  ]);
  const now = Date.now();
  const today = new Date(new Date().toDateString()).getTime();
  const deals = insights.map(({ deal: d, ...i }) => {
    const daysInStage = Math.floor((now - d.stageChangedAt.getTime()) / 86_400_000);
    const term = i.draft?.termMonths;
    return {
      id: d.id,
      stage: d.stage,
      structureType: i.structure,
      ownerId: d.ownerId,
      version: d.version,
      reference: d.reference,
      title: d.title,
      customerName: d.customer?.companyName ?? i.channelLabel,
      structure: i.structure ? (i.structure === 'SALE' ? 'Sale' : `${SCENARIO_LABEL[i.structure]} ${term}m`) : i.programme ? 'Opportunity model' : i.tcv > 0 ? 'Estimate only' : 'Not modelled',
      stageLabel: STAGE_LABEL[d.stage],
      stageTone: stageTone(d.stage),
      ownerName: d.owner.name,
      mine: d.ownerId === user.id,
      mrr: i.mrr,
      tcv: i.tcv,
      valueMonths: i.programme ? i.programme.horizonMonths : (term ?? null),
      probability: i.probability,
      weighted: i.tcv * i.probability,
      closeDate: d.expectedCloseDate?.toISOString() ?? null,
      closePast: !!d.expectedCloseDate && d.expectedCloseDate.getTime() < today,
      nextAction: d.nextAction,
      nextActionDue: d.nextActionDue?.toISOString() ?? null,
      overdue: !!d.nextActionDue && d.nextActionDue.getTime() < today,
      daysInStage,
      stalled: daysInStage > assumptions.stalledDealDays,
      costConfirmed: i.programme ? i.programme.costConfirmed : null,
      updated: d.updatedAt.toISOString(),
    };
  });
  const owners = [...new Map(insights.map((i) => [i.deal.ownerId, { id: i.deal.ownerId, name: i.deal.owner.name }])).values()];
  return (
    <>
      <PageHeader width="max-w-5xl" title="Deals" subtitle={`${deals.length} ${deals.length === 1 ? 'deal' : 'deals'}`} />
      <div className="mx-auto max-w-5xl pb-12">
        <DealList deals={deals} owners={owners} customers={customers.map((c) => ({ id: c.id, name: c.companyName }))} resellers={resellers} canSeeAll={viewAll} preselectParty={customer ? `c:${customer}` : reseller ? `r:${reseller}` : undefined} />
      </div>
    </>
  );
}
