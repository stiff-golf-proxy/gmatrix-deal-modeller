'use client';

import { ChevronRight, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchField } from '@/components/ui/SearchField';
import { Sheet } from '@/components/ui/Sheet';
import { formatRand } from '@/lib/format';
import { CustomerForm } from './CustomerForm';

export interface CustomerRow {
  id: string;
  companyName: string;
  contactPerson: string | null;
  registrationNo: string | null;
  openDeals: number;
  signedMrr: number;
  missingForContract: string[];
}

export function CustomerList({ customers, canEdit }: { customers: CustomerRow[]; canEdit: boolean }) {
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? customers.filter((c) => [c.companyName, c.contactPerson ?? '', c.registrationNo ?? ''].some((s) => s.toLowerCase().includes(q))) : customers;
  }, [customers, query]);

  const sheet = (
    <Sheet open={adding} onClose={() => setAdding(false)} title="New customer">
      {adding ? <CustomerForm customer={null} onDone={() => setAdding(false)} onCreated={(id) => router.push(`/customers/${id}`)} /> : null}
    </Sheet>
  );

  if (customers.length === 0) {
    return (
      <>
        <EmptyState icon={Users} title="No customers yet" message="Add a customer to start modelling a deal for them." action={canEdit ? <Button onClick={() => setAdding(true)}>Add customer</Button> : undefined} />
        {sheet}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField value={query} onChange={setQuery} placeholder="Search company, contact or registration number" label="Search customers" />
        {canEdit ? (
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden /> Add customer
          </Button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
        {visible.length === 0 ? <p className="px-4 py-8 text-center text-subhead text-label-2">No customers match “{query}”.</p> : null}
        <ul className="divide-y divide-separator">
          {visible.map((c) => (
            <li key={c.id}>
              <Link href={`/customers/${c.id}`} className="flex min-h-14 items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium">{c.companyName}</span>
                  <span className="block truncate text-footnote text-label-2">
                    {[c.contactPerson, c.openDeals ? `${c.openDeals} open deal${c.openDeals === 1 ? '' : 's'}` : null, c.missingForContract.length ? `missing ${c.missingForContract.join(', ')}` : null].filter(Boolean).join(' · ') || 'No deals yet'}
                  </span>
                </span>
                {c.signedMrr > 0 ? (
                  <span className="num text-right text-subhead">
                    {formatRand(c.signedMrr)}
                    <span className="block text-caption text-label-2">MRR signed</span>
                  </span>
                ) : null}
                <ChevronRight className="size-4 shrink-0 text-label-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {sheet}
    </div>
  );
}
