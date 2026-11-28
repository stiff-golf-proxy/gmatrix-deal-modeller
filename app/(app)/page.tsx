import Link from 'next/link';
import { CoverageView } from '@/components/coverage/CoverageView';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { PageHeader } from '@/components/shell/PageHeader';
import { cn } from '@/components/ui/cn';
import { can } from '@/lib/auth/permissions';
import { monthKey } from '@/lib/coverage/engine';
import { loadCoverage } from '@/lib/insights/data';
import { loadPortfolio } from '@/lib/insights/portfolio';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Overview' };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireUser();
  const { view } = await searchParams;
  const portfolio = view === 'portfolio';
  const tabs = (
    <nav aria-label="Overview" className="inline-flex rounded-[9px] bg-surface-2 p-0.5">
      {(
        [
          ['coverage', 'Coverage'],
          ['portfolio', 'Portfolio'],
        ] as const
      ).map(([v, l]) => (
        <Link key={v} href={v === 'coverage' ? '/' : '/?view=portfolio'} aria-current={(v === 'portfolio') === portfolio ? 'page' : undefined} className={cn('min-h-11 rounded-[7px] px-4 py-2.5 text-subhead font-medium', (v === 'portfolio') === portfolio && 'bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12)]')}>
          {l}
        </Link>
      ))}
    </nav>
  );
  const today = monthKey(new Date());
  if (portfolio) {
    const data = await loadPortfolio(user);
    return (
      <>
        <PageHeader width="max-w-6xl" title="Overview" subtitle="Portfolio — approved and signed deals" actions={tabs} />
        <div className="mx-auto max-w-6xl pb-12">
          <PortfolioView data={data} />
        </div>
      </>
    );
  }
  const cov = await loadCoverage();
  return (
    <>
      <PageHeader width="max-w-6xl" title="Overview" subtitle={`Overhead coverage · ${new Date().toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' })}`} actions={tabs} />
      <div className="mx-auto max-w-6xl pb-12">
        <CoverageView
          c={cov.result}
          today={today}
          target={cov.target ? cov.target.slice(0, 7) : null}
          opening={cov.opening ? { monthly: Number(cov.opening.monthlyContribution), status: cov.opening.status, basis: cov.opening.basisNote } : null}
          canEdit={can(user.role, 'overheads.edit')}
          byChannel={cov.byChannel}
        />
      </div>
    </>
  );
}
