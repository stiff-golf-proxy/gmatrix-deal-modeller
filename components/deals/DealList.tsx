'use client';

import { Briefcase, ChevronRight, FileUp, Plus } from 'lucide-react';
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
  stage: string;
  structureType: 'SALE' | 'RENTAL' | 'CUSTOM' | null;
  ownerId: string;
  version: number;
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

const OPEN = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH'];
const STAGE_OPTIONS = [
  ['open', 'Open'],
  ['all', 'All stages'],
  ['LEAD', 'Lead'],
  ['QUALIFIED', 'Qualified'],
  ['MODELLING', 'Modelling'],
  ['PROPOSED', 'Proposed'],
  ['NEGOTIATION', 'Negotiation'],
  ['AWAITING_APPROVAL', 'Awaiting approval'],
  ['APPROVED', 'Approved'],
  ['SENT_TO_DRAFTSMITH', 'Sent to DraftSmith'],
  ['SIGNED', 'Signed'],
  ['LOST', 'Lost'],
  ['LAPSED', 'Lapsed'],
] as const;
const PERIODS = [
  ['any', 'Any time', Infinity],
  ['30', 'Last 30 days', 30],
  ['90', 'Last 90 days', 90],
  ['365', 'Last 12 months', 365],
] as const;
const filterCls = 'min-h-11 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead text-label';

export function DealList({ deals, customers, owners, canSeeAll, preselectCustomer }: { deals: DealRow[]; customers: { id: string; name: string }[]; owners: { id: string; name: string }[]; canSeeAll: boolean; preselectCustomer?: string }) {
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('open');
  const [structure, setStructure] = useState('all');
  const [owner, setOwner] = useState('all');
  const [period, setPeriod] = useState('any');
  const [sort, setSort] = useState<'updated' | 'value' | 'customer'>('updated');
  const [creating, setCreating] = useState(!!preselectCustomer);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const days = PERIODS.find((p) => p[0] === period)![2];
    const since = Date.now() - days * 86_400_000;
    const rows = deals.filter(
      (d) =>
        (stage === 'all' || (stage === 'open' ? OPEN.includes(d.stage) : d.stage === stage)) &&
        (structure === 'all' || d.structureType === structure) &&
        (owner === 'all' || (owner === 'mine' ? d.mine : d.ownerId === owner)) &&
        (days === Infinity || new Date(d.updated).getTime() >= since) &&
        (!q || [d.customerName, d.title, d.reference].some((s) => s.toLowerCase().includes(q))),
    );
    return [...rows].sort((a, b) => (sort === 'value' ? b.tcv - a.tcv : sort === 'customer' ? a.customerName.localeCompare(b.customerName) : b.updated.localeCompare(a.updated)));
  }, [deals, query, stage, structure, owner, period, sort]);
  const filtered = stage !== 'open' || structure !== 'all' || owner !== 'all' || period !== 'any' || query !== '';
  const reset = () => {
    setQuery('');
    setStage('open');
    setStructure('all');
    setOwner('all');
    setPeriod('any');
  };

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
        <Link href="/deals/import" className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-semibold text-accent hover:bg-separator">
          <FileUp className="size-4" aria-hidden /> From a document
        </Link>
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden /> New deal
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        <select aria-label="Stage" className={filterCls} value={stage} onChange={(e) => setStage(e.target.value)}>
          {STAGE_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select aria-label="Structure" className={filterCls} value={structure} onChange={(e) => setStructure(e.target.value)}>
          <option value="all">Any structure</option>
          <option value="SALE">Sale</option>
          <option value="RENTAL">Rental</option>
          <option value="CUSTOM">Custom</option>
        </select>
        {canSeeAll ? (
          <select aria-label="Owner" className={filterCls} value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="all">Everyone</option>
            <option value="mine">Mine</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        ) : null}
        <select aria-label="Updated" className={filterCls} value={period} onChange={(e) => setPeriod(e.target.value)}>
          {PERIODS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select aria-label="Sort by" className={filterCls} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="updated">Recently updated</option>
          <option value="value">Highest value</option>
          <option value="customer">Customer A–Z</option>
        </select>
        {filtered ? (
          <Button variant="plain" onClick={reset}>
            Clear
          </Button>
        ) : null}
        <span className="ml-auto text-footnote text-label-2" aria-live="polite">
          {visible.length} of {deals.length}
        </span>
      </div>
      <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
        {visible.length === 0 ? (
          <p className="px-4 py-8 text-center text-subhead text-label-2">
            No deals match these filters.{' '}
            <button type="button" onClick={reset} className="font-medium text-accent">
              Clear filters
            </button>
          </p>
        ) : null}
        <ul className="divide-y divide-separator">
          {visible.map((d) => (
            <li key={d.id}>
              <Link href={`/deals/${d.id}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium">{d.customerName}</span>
                  <span className="block truncate text-footnote text-label-2">
                    {d.title} · {d.reference}
                    {d.version > 1 ? ` v${d.version}` : ''} · {d.structure} · {d.ownerName}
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
