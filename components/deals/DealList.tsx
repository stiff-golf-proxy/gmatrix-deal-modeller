'use client';

import { Briefcase, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useMemo, useState } from 'react';
import { createDeal } from '@/app/actions/deals';
import type { FormState } from '@/app/actions/auth';
import { FormError } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchField } from '@/components/ui/SearchField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { submitKeepingValues } from '@/components/ui/form';
import { formatRand } from '@/lib/format';

export interface DealRow {
  id: string;
  reference: string;
  title: string;
  customerName: string;
  structure: string;
  stageLabel: string;
  stageTone: 'positive' | 'negative' | 'caution' | 'neutral';
  ownerName: string;
  mine: boolean;
  mrr: number;
  tcv: number;
  updated: string;
}

export function DealList({ deals, customers, canSeeAll, preselectCustomer }: { deals: DealRow[]; customers: { id: string; name: string }[]; canSeeAll: boolean; preselectCustomer?: string }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [creating, setCreating] = useState(!!preselectCustomer);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deals.filter((d) => (scope === 'all' || d.mine) && (!q || [d.customerName, d.title, d.reference].some((s) => s.toLowerCase().includes(q))));
  }, [deals, query, scope]);

  const sheet = (
    <Sheet open={creating} onClose={() => setCreating(false)} title="New deal" subtitle="You can add more scenarios once it’s created.">
      {creating ? <NewDealForm customers={customers} preselect={preselectCustomer} onCancel={() => setCreating(false)} /> : null}
    </Sheet>
  );

  if (deals.length === 0)
    return (
      <>
        <EmptyState icon={Briefcase} title="No deals yet" message="Model your first deal as a sale, a rental or a custom schedule." action={<Button onClick={() => setCreating(true)}>New deal</Button>} />
        {sheet}
      </>
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField value={query} onChange={setQuery} placeholder="Search customer, title or reference" label="Search deals" />
        {canSeeAll ? (
          <SegmentedControl
            label="Whose deals"
            value={scope}
            onChange={setScope}
            segments={[
              { value: 'all', label: 'All' },
              { value: 'mine', label: 'Mine' },
            ]}
          />
        ) : null}
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden /> New deal
        </Button>
      </div>
      <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
        {visible.length === 0 ? <p className="px-4 py-8 text-center text-subhead text-label-2">No deals match.</p> : null}
        <ul className="divide-y divide-separator">
          {visible.map((d) => (
            <li key={d.id}>
              <Link href={`/deals/${d.id}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium">{d.customerName}</span>
                  <span className="block truncate text-footnote text-label-2">
                    {d.title} · {d.reference} · {d.structure} · {d.ownerName}
                  </span>
                  <Badge tone={d.stageTone} className="mt-1.5">
                    {d.stageLabel}
                  </Badge>
                </span>
                <span className="num shrink-0 text-right text-subhead">
                  {formatRand(d.mrr)}
                  <span className="block text-caption text-label-2">/ month · TCV {formatRand(d.tcv)}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-label-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <p className="px-1 text-footnote text-label-2">Search, filters, versions and cloning arrive with the full deal library in step 6.</p>
      {sheet}
    </div>
  );
}

function NewDealForm({ customers, preselect, onCancel }: { customers: { id: string; name: string }[]; preselect?: string; onCancel: () => void }) {
  const [state, action, pending] = useActionState<FormState & { id?: string }, FormData>(createDeal, {});
  const [type, setType] = useState<'RENTAL' | 'SALE' | 'CUSTOM'>('RENTAL');
  const router = useRouter();
  useEffect(() => {
    if (state.ok && state.id) router.push(`/deals/${state.id}`);
  }, [state, router]);
  const e = state.fieldErrors ?? {};
  if (customers.length === 0)
    return (
      <div className="space-y-4">
        <p className="text-subhead">Add the customer first, then come back to model the deal.</p>
        <Link href="/customers" className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-accent px-4 font-semibold text-accent-text">
          Go to Customers
        </Link>
      </div>
    );
  return (
    <form onSubmit={submitKeepingValues(action)} className="space-y-5" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="customerId" className="block px-1 text-footnote font-medium text-label-2">
          Customer
        </label>
        <select id="customerId" name="customerId" defaultValue={preselect ?? ''} aria-invalid={e.customerId ? true : undefined} className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body">
          <option value="" disabled>
            Choose a customer
          </option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {e.customerId ? <p role="alert" className="px-1 text-footnote text-negative">{e.customerId}</p> : null}
      </div>
      <TextField label="Short title" name="title" placeholder="e.g. Depot trackers, phase 1" error={e.title} autoComplete="off" />
      <div className="space-y-1.5">
        <span className="block px-1 text-footnote font-medium text-label-2">Start with</span>
        <input type="hidden" name="type" value={type} />
        <SegmentedControl
          label="Start with"
          value={type}
          onChange={setType}
          segments={[
            { value: 'RENTAL', label: 'Rental' },
            { value: 'SALE', label: 'Sale' },
            { value: 'CUSTOM', label: 'Custom' },
          ]}
        />
      </div>
      <FormError>{state.error}</FormError>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={pending || (state.ok && !!state.id)}>
          Create deal
        </Button>
      </div>
    </form>
  );
}
