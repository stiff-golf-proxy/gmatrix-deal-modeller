import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/shell/PageHeader';
import { ProposalEditor } from '@/components/proposal/ProposalEditor';
import { canEditDeal } from '@/lib/deals/repo';
import { loadProposal } from '@/lib/proposal/load';
import { requireUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';

export const metadata = { title: 'Proposal' };

export default async function ProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const p = await loadProposal(id, user);
  if (!p) notFound();
  const branding = await getSetting('branding');
  const d = p.deal;
  const name = d.customer?.companyName ?? d.reseller?.registeredName ?? 'Deal';
  return (
    <>
      <PageHeader width="max-w-7xl" back={{ href: `/deals/${d.id}`, label: name }} title="Proposal" subtitle={`${d.title} · ${d.reference}`} />
      <div className="mx-auto max-w-7xl pb-12">
        <ProposalEditor
          dealId={d.id}
          editable={canEditDeal(user, d)}
          initial={p.settings}
          base={{ reference: d.reference, title: d.title, companyName: branding.companyName, customer: p.model.customer, scenarios: p.scenarios, selectedId: p.selectedId, vatRatePct: p.vatRatePct, programme: p.programme }}
        />
      </div>
    </>
  );
}
