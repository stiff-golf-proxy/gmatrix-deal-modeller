import { notFound, redirect } from 'next/navigation';
import { PageHeader } from '@/components/shell/PageHeader';
import { ReviewExtraction } from '@/components/quotes/ReviewExtraction';
import type { StoredExtraction } from '@/app/actions/quotes';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Check what was read' };

export default async function ReviewPage({ params }: { params: Promise<{ docId: string }> }) {
  const { docId } = await params;
  const user = await requireUser();
  const doc = await prisma.opportunityDocument.findUnique({ where: { id: docId } });
  if (!doc || doc.uploadedById !== user.id) notFound();
  if (doc.confirmedAt && doc.dealId) redirect(`/deals/${doc.dealId}`);
  const stored = doc.extraction as unknown as StoredExtraction;
  const viewAll = can(user.role, 'deals.viewAll');
  const [customers, deals, products] = await Promise.all([
    prisma.customer.findMany({ orderBy: { companyName: 'asc' }, select: { id: true, companyName: true } }),
    prisma.deal.findMany({ where: { isCurrentVersion: true, stage: { notIn: ['SIGNED', 'LOST', 'LAPSED', 'SENT_TO_DRAFTSMITH'] }, ...(viewAll ? {} : { ownerId: user.id }) }, select: { id: true, reference: true, title: true, customerId: true } }),
    prisma.product.findMany({ where: { active: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  return (
    <>
      <PageHeader width="max-w-6xl" back={{ href: '/deals/import', label: 'Upload another' }} title="Check what was read" subtitle="Correct anything that’s wrong. Items marked Check had low confidence." />
      <div className="mx-auto max-w-6xl pb-12">
        <ReviewExtraction
          docId={doc.id}
          fileName={doc.fileName}
          initial={stored.extraction}
          findings={stored.findings}
          match={stored.match}
          model={stored.model}
          customers={customers.map((c) => ({ id: c.id, name: c.companyName }))}
          deals={deals.map((d) => ({ id: d.id, label: `${d.reference} — ${d.title}`, customerId: d.customerId }))}
          products={products}
        />
      </div>
    </>
  );
}
