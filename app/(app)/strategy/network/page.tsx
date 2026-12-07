import { NetworkMap } from '@/components/strategy/NetworkMap';
import { StrategyTabs } from '@/components/strategy/StrategyTabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { requirePermission } from '@/lib/session';
import { loadNetwork } from '@/lib/strategy/loadNetwork';

export const metadata = { title: 'Reseller network' };

export default async function NetworkPage() {
  await requirePermission('strategy.view');
  const resellers = await loadNetwork();
  return (
    <>
      <PageHeader width="max-w-6xl" title="Strategy" subtitle="Reseller network: the countries where partners sell G-Matrix, how far each relationship has got, and the deals running through them." />
      <div className="mx-auto max-w-6xl space-y-6">
        <StrategyTabs />
        <NetworkMap resellers={resellers} />
      </div>
    </>
  );
}
