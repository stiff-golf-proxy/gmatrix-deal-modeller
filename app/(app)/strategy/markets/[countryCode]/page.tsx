import { notFound } from 'next/navigation';
import { CountryView } from '@/components/research/CountryView';
import { StrategyTabs } from '@/components/strategy/StrategyTabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { countryName, isCountryCode } from '@/lib/geo/countries';
import { loadMarketCountry } from '@/lib/research/load';
import { requirePermission } from '@/lib/session';

export async function generateMetadata({ params }: { params: Promise<{ countryCode: string }> }) {
  const { countryCode } = await params;
  const code = countryCode.toUpperCase();
  return { title: isCountryCode(code) ? `${countryName(code)} · Markets` : 'Markets' };
}

export default async function MarketCountryPage({ params }: { params: Promise<{ countryCode: string }> }) {
  const user = await requirePermission('research.view');
  const code = (await params).countryCode.toUpperCase();
  if (!isCountryCode(code)) notFound();
  const data = await loadMarketCountry(code);
  if (!data) notFound();
  return (
    <>
      <PageHeader width="max-w-6xl" title="Strategy" subtitle={`Markets: ${countryName(code)} — scores and evidence, network coverage, the country profile and reseller candidates.`} />
      <div className="mx-auto max-w-6xl space-y-6">
        <StrategyTabs />
        <CountryView data={data} editable={can(user.role, 'research.edit')} />
      </div>
    </>
  );
}
