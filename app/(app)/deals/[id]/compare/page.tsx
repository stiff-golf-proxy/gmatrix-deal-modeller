import { notFound } from 'next/navigation';
import { ComparisonView } from '@/components/deals/ComparisonView';
import { PageHeader } from '@/components/shell/PageHeader';
import { canViewDeal, loadDeal, scenarioToDraft } from '@/lib/deals/repo';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Compare scenarios' };

export default async function ComparePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const deal = await loadDeal(id);
  if (!deal || !canViewDeal(user, deal)) notFound();
  const scenarios = deal.scenarios.map(scenarioToDraft);
  const selected = deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
  const name = deal.customer?.companyName ?? deal.reseller?.registeredName ?? 'Deal';
  return (
    <>
      <PageHeader width="max-w-6xl" back={{ href: `/deals/${deal.id}`, label: name }} title="Compare scenarios" subtitle={`${deal.title} · ${deal.reference} · ${scenarios.length} scenario${scenarios.length === 1 ? '' : 's'}`} />
      <div className="mx-auto max-w-6xl pb-12">
        <ComparisonView scenarios={scenarios} selectedId={selected?.id ?? ''} />
      </div>
    </>
  );
}
