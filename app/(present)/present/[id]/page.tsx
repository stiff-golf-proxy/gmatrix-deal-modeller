import Link from 'next/link';
import { notFound } from 'next/navigation';
import { X } from 'lucide-react';
import { ProposalView } from '@/components/proposal/ProposalView';
import { audit } from '@/lib/audit';
import { loadProposal } from '@/lib/proposal/load';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Proposal' };

export default async function PresentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const p = await loadProposal(id, user);
  if (!p) notFound();
  await audit({ actorId: user.id, actorLabel: user.email, action: 'proposal.presented', entityType: 'Deal', entityId: id, summary: `Opened ${p.deal.reference} in Customer mode` });
  return (
    <>
      <Link href={`/deals/${id}/proposal`} aria-label="Leave Customer mode" className="glass fixed right-4 top-4 z-40 flex size-11 items-center justify-center rounded-full text-label-2 shadow-card hover:text-label">
        <X className="size-5" aria-hidden />
      </Link>
      <ProposalView model={p.model} variant="present" />
    </>
  );
}
