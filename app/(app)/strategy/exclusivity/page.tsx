import { ExclusivityView } from '@/components/strategy/ExclusivityView';
import { StrategyTabs } from '@/components/strategy/StrategyTabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { requirePermission } from '@/lib/session';
import { loadStructure } from '@/lib/strategy/load';
import { loadExclusivities } from '@/lib/strategy/loadExclusivity';

export const metadata = { title: 'Exclusivity map' };

export default async function ExclusivityPage() {
  const user = await requirePermission('strategy.view');
  const [{ exclusivities, deals }, { entities }] = await Promise.all([loadExclusivities(), loadStructure()]);
  return (
    <>
      <PageHeader width="max-w-6xl" title="Strategy" subtitle="Exclusivity map: who holds which product, in which sector and territory, where rights overlap, and whether the deals meet their minimums." />
      <div className="mx-auto max-w-6xl space-y-6">
        <StrategyTabs />
        <ExclusivityView exclusivities={exclusivities} deals={deals} entities={entities.map((e) => ({ id: e.id, name: e.name }))} editable={can(user.role, 'strategy.edit')} />
      </div>
    </>
  );
}
