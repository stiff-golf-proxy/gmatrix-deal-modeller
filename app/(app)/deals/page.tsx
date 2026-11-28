import { DealList } from '@/components/deals/DealList';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { selectedMrr } from '@/lib/customers';
import { resellerOptions } from '@/lib/resellers/options';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { SCENARIO_LABEL, STAGE_LABEL, stageTone } from '@/lib/stages';

export const metadata = { title: 'Deals' };

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ new?: string; customer?: string; reseller?: string }> }) {
  const user = await requireUser();
  const { customer, reseller } = await searchParams;
  const viewAll = can(user.role, 'deals.viewAll');
  const [rows, customers, resellers] = await Promise.all([
    prisma.deal.findMany({
      where: { isCurrentVersion: true, ...(viewAll ? {} : { ownerId: user.id }) },
      orderBy: { updatedAt: 'desc' },
      include: { customer: { select: { companyName: true } }, reseller: { select: { registeredName: true } }, owner: { select: { name: true } }, scenarios: { select: { selected: true, type: true, termMonths: true, results: true } } },
    }),
    prisma.customer.findMany({ orderBy: { companyName: 'asc' }, select: { id: true, companyName: true } }),
    resellerOptions(user),
  ]);
  const deals = rows.map((d) => {
    const s = d.scenarios.find((x) => x.selected) ?? d.scenarios[0];
    return {
      id: d.id,
      stage: d.stage,
      structureType: s?.type ?? null,
      ownerId: d.ownerId,
      version: d.version,
      reference: d.reference,
      title: d.title,
      customerName: d.customer?.companyName ?? d.reseller?.registeredName ?? 'No customer',
      structure: s ? (s.type === 'SALE' ? 'Sale' : `${SCENARIO_LABEL[s.type]} ${s.termMonths}m`) : 'Not modelled',
      stageLabel: STAGE_LABEL[d.stage],
      stageTone: stageTone(d.stage),
      ownerName: d.owner.name,
      mine: d.ownerId === user.id,
      mrr: selectedMrr(d.scenarios),
      tcv: ((s?.results as { tcv?: number } | null)?.tcv ?? 0) as number,
      updated: d.updatedAt.toISOString(),
    };
  });
  return (
    <>
      <PageHeader width="max-w-4xl" title="Deals" subtitle={`${deals.length} ${deals.length === 1 ? 'deal' : 'deals'}`} />
      <div className="mx-auto max-w-4xl">
        <DealList deals={deals} owners={[...new Map(rows.map((r) => [r.ownerId, { id: r.ownerId, name: r.owner.name }])).values()]} customers={customers.map((c) => ({ id: c.id, name: c.companyName }))} resellers={resellers} canSeeAll={viewAll} preselectParty={customer ? `c:${customer}` : reseller ? `r:${reseller}` : undefined} />
      </div>
    </>
  );
}
