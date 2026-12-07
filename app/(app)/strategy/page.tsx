import { StrategyTabs } from '@/components/strategy/StrategyTabs';
import { StructureView } from '@/components/strategy/StructureView';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { requirePermission } from '@/lib/session';
import { loadStructure } from '@/lib/strategy/load';

export const metadata = { title: 'Strategy' };

export default async function StrategyPage() {
  const user = await requirePermission('strategy.view');
  const { entities, holdings } = await loadStructure();
  return (
    <>
      <PageHeader width="max-w-6xl" title="Strategy" subtitle="Group structure: companies, JVs, trusts and partners, and who ultimately owns what. Admin and Management only." />
      <div className="mx-auto max-w-6xl space-y-6">
        <StrategyTabs />
        <StructureView entities={entities} holdings={holdings} editable={can(user.role, 'strategy.edit')} />
      </div>
    </>
  );
}
