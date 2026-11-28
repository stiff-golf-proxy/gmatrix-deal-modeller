import { PageHeader } from '@/components/shell/PageHeader';
import { ResellersView } from '@/components/resellers/ResellersView';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { loadResellerPerformance } from '@/lib/insights/resellers';
import { resellerName, resellerScope } from '@/lib/resellers/access';
import { agreementState, expiryState } from '@/lib/resellers/agreement';
import { PERIODS, type PeriodKey } from '@/lib/resellers/performance';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Resellers' };

export default async function ResellersPage({ searchParams }: { searchParams: Promise<{ view?: string; period?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const period = (PERIODS.some((p) => p.key === sp.period) ? sp.period : '12m') as PeriodKey;
  const [perf, resellers] = await Promise.all([
    loadResellerPerformance(user, period),
    prisma.reseller.findMany({ where: resellerScope(user), include: { accountManager: { select: { name: true } }, documents: { select: { expiresAt: true, type: true } } }, orderBy: { registeredName: 'asc' } }),
  ]);
  const byKey = new Map(perf.rows.map((r) => [r.key, r]));
  const rows = resellers.map((r) => {
    const p = byKey.get(r.id)!;
    const expiring = r.documents.map((d) => expiryState(d.expiresAt)).filter((s) => s === 'due_30' || s === 'due_60' || s === 'expired');
    return {
      id: r.id,
      name: resellerName(r),
      registeredName: r.registeredName,
      status: r.status,
      region: r.region,
      manager: r.accountManager?.name ?? null,
      revenue: p.revenue,
      gp: p.gp,
      annuityShare: p.annuityShare,
      mrrBook: p.mrrBook,
      flags: p.flags,
      agreement: agreementState(r.agreementEnd),
      documentsDue: expiring.length,
      documentsExpired: expiring.filter((s) => s === 'expired').length,
    };
  });
  return (
    <>
      <PageHeader width="max-w-7xl" title="Resellers" subtitle={`${rows.length} ${rows.length === 1 ? 'reseller' : 'resellers'}${can(user.role, 'resellers.viewAll') ? '' : ' you manage'}`} />
      <div className="mx-auto max-w-7xl pb-12">
        <ResellersView view={sp.view === 'league' ? 'league' : 'register'} period={period} rows={rows} league={perf.rows} canCreate={can(user.role, 'deals.create')} unmodelledSigned={perf.unmodelledSigned} />
      </div>
    </>
  );
}
