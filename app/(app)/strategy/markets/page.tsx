import { MarketsView } from '@/components/research/MarketsView';
import { StrategyTabs } from '@/components/strategy/StrategyTabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { loadMarkets } from '@/lib/research/load';
import { requirePermission } from '@/lib/session';

export const metadata = { title: 'Markets' };

export default async function MarketsPage() {
  const user = await requirePermission('research.view');
  const data = await loadMarkets();
  return (
    <>
      <PageHeader width="max-w-6xl" title="Strategy" subtitle="Markets: rank countries for expansion, profile the shortlist, then find and qualify resellers there." />
      <div className="mx-auto max-w-6xl space-y-6">
        <StrategyTabs />
        <MarketsView {...data} editable={can(user.role, 'research.edit')} />
      </div>
    </>
  );
}
