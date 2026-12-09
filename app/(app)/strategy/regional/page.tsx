import { RegionalView } from '@/components/strategy/RegionalView';
import { StrategyTabs } from '@/components/strategy/StrategyTabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { loadContributionData } from '@/lib/insights/contributionsData';
import { requirePermission } from '@/lib/session';
import { loadSegments } from '@/lib/strategy/loadSegments';

export const metadata = { title: 'Regional pillars' };

export default async function RegionalPage() {
  const user = await requirePermission('strategy.view');
  const [segments, contributions] = await Promise.all([loadSegments(), loadContributionData(user)]);
  return (
    <>
      <PageHeader width="max-w-6xl" title="Strategy" subtitle="Regional: the pillars the local business runs on, their sub-sets, and how much of the pipeline each one carries." />
      <div className="mx-auto max-w-6xl space-y-6 pb-12">
        <StrategyTabs />
        <RegionalView segments={segments} contributions={contributions} editable={can(user.role, 'strategy.edit')} />
      </div>
    </>
  );
}
