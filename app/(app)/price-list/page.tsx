import { PriceListView } from '@/components/pricing/PriceListView';
import { PageHeader } from '@/components/shell/PageHeader';
import { STANDARD_2026_06 } from '@/lib/pricing/pricelist';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Price list' };

export default async function PriceListPage() {
  await requireUser();
  const list = STANDARD_2026_06;
  const effective = new Date(`${list.effective}T00:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return (
    <>
      <PageHeader width="max-w-6xl" title="Price list" subtitle={`${list.tier} · version ${list.version} · effective ${effective} · ${list.document} · ${list.basis}`} />
      <div className="mx-auto max-w-6xl">
        <PriceListView list={list} />
      </div>
    </>
  );
}
