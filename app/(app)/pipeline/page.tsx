import { PageHeader } from '@/components/shell/PageHeader';
import { PipelineView } from '@/components/pipeline/PipelineView';
import { prisma } from '@/lib/db';
import { loadPipeline } from '@/lib/insights/pipeline';
import { loadContributionData } from '@/lib/insights/contributionsData';
import { resellerOptions } from '@/lib/resellers/options';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Pipeline' };

export default async function PipelinePage() {
  const user = await requireUser();
  const [data, contributions, customers, resellers] = await Promise.all([loadPipeline(user), loadContributionData(user), prisma.customer.findMany({ orderBy: { companyName: 'asc' }, select: { id: true, companyName: true } }), resellerOptions(user)]);
  return (
    <>
      <PageHeader width="max-w-7xl" title="Pipeline" subtitle={`${data.rows.length} open · ${data.viewAll ? 'everyone' : 'your deals'}`} />
      <div className="mx-auto max-w-7xl pb-12">
        <PipelineView data={data} contributions={contributions} customers={customers.map((c) => ({ id: c.id, name: c.companyName }))} resellers={resellers} />
      </div>
    </>
  );
}
