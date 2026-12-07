import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/shell/PageHeader';
import { ProgrammeView } from '@/components/programme/ProgrammeView';
import { StartProgramme } from '@/components/programme/StartProgramme';
import { Card } from '@/components/ui/Card';
import { canEditDeal, canViewDeal, loadDeal } from '@/lib/deals/repo';
import { parseProgramme, type ProgrammeInput } from '@/lib/programme';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Opportunity model' };

export default async function ProgrammePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const deal = await loadDeal(id);
  if (!deal || !canViewDeal(user, deal)) notFound();
  const editable = canEditDeal(user, deal);
  const name = deal.customer?.companyName ?? deal.reseller?.registeredName ?? 'Deal';

  let programme: ProgrammeInput | null = null;
  let problem: string | null = null;
  if (deal.programme) {
    try {
      programme = parseProgramme(deal.programme);
    } catch (e) {
      problem = e instanceof Error ? e.message : 'The stored model could not be read.';
    }
  }

  return (
    <>
      <PageHeader width="max-w-7xl" back={{ href: `/deals/${deal.id}`, label: name }} title="Opportunity model" subtitle={`${deal.title} · ${deal.reference}`} />
      <div className="mx-auto max-w-7xl pb-12">
        {programme ? (
          <ProgrammeView dealId={deal.id} initial={programme} editable={editable} />
        ) : (
          <Card className="space-y-3 p-6">
            <h2 className="text-headline font-semibold">{problem ? 'This model needs attention' : 'No opportunity model yet'}</h2>
            <p className="text-subhead text-label-2">
              {problem ??
                'An opportunity model lays out a multi-part deal (development fees, hardware sold or rented, recurring services) on one rollout timeline, with cases, gates and the funding it needs.'}
            </p>
            {editable ? <StartProgramme dealId={deal.id} /> : null}
          </Card>
        )}
      </div>
    </>
  );
}
