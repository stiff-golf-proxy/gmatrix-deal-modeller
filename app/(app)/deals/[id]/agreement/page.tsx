import { notFound } from 'next/navigation';
import { AgreementPreflight } from '@/components/agreements/AgreementPreflight';
import { PageHeader } from '@/components/shell/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { FileSignature } from 'lucide-react';
import { prepareAgreementPack } from '@/lib/agreements/prepare';
import { draftsmithMode } from '@/lib/integrations/draftsmith';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Convert to Agreement' };

export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const p = await prepareAgreementPack(id, user);
  if (!p) notFound();
  const name = p.deal.customer?.companyName ?? p.deal.reseller?.registeredName ?? 'Deal';
  const header = <PageHeader width="max-w-6xl" back={{ href: `/deals/${id}`, label: name }} title="Convert to Agreement" subtitle={`${p.deal.title} · ${p.deal.reference} v${p.deal.version} · DraftSmith ${draftsmithMode() === 'mock' ? '(mock)' : ''}`} />;
  if ('error' in p) {
    return (
      <>
        {header}
        <div className="mx-auto max-w-6xl rounded-[var(--radius-card)] bg-surface shadow-card">
          <EmptyState icon={FileSignature} title="Not ready yet" message={p.error ?? "This deal isn’t ready to convert yet."} />
        </div>
      </>
    );
  }
  const ruleTemplates = p.selection.agreements.map((a) => a.templateId);
  return (
    <>
      {header}
      <div className="mx-auto max-w-6xl pb-12">
        <AgreementPreflight
          d={{
            dealId: id,
            summary: p.summary,
            blockers: p.blockers,
            stage: p.deal.stage,
            uncovered: p.selection.uncovered,
            features: p.deal.features,
            pack: p.pack.map((x) => ({ templateId: x.templateId, name: x.name, reason: x.reason, overridden: x.overridden, status: x.existing?.status ?? null, contractId: x.existing?.draftsmithContractId ?? null, fields: x.fields.map((f) => ({ key: f.key, label: f.label, type: f.type, required: f.required, value: f.value, source: f.source, missing: f.missing })) })),
            inputs: p.inputs,
            setup: p.setup,
            ruleTemplates,
            templates: p.templates,
            alreadySent: p.alreadySent,
            mock: draftsmithMode() === 'mock',
            canSend: p.deal.ownerId === user.id || user.role !== 'SALES',
          }}
        />
      </div>
    </>
  );
}
