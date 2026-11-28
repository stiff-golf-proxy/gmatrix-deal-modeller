import { PageHeader } from '@/components/shell/PageHeader';
import { UploadDocument } from '@/components/quotes/UploadDocument';
import { requirePermission } from '@/lib/session';

export const metadata = { title: 'Add from a document' };

export default async function ImportPage() {
  await requirePermission('deals.create');
  return (
    <>
      <PageHeader width="max-w-3xl" back={{ href: '/deals', label: 'Deals' }} title="Add from a document" subtitle="Claude reads the document; you check every detail before anything is created." />
      <div className="mx-auto max-w-3xl pb-12">
        <UploadDocument />
      </div>
    </>
  );
}
