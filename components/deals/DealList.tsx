'use client';

import { AlertTriangle, ArrowRight, Briefcase, CalendarClock, ChevronRight, Clock, FileUp, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useMemo, useState } from 'react';
import { createDeal } from '@/app/actions/deals';
import { EndUserField, PartyPicker } from './PartyPicker';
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
import { cn } from '@/components/ui/cn';
import { formatRandCompact } from '@/lib/format';
import { compareClosing, comparePriority, flagsFor, isOpen, needsAttention, stageStep, STAGE_ORDER, type SortKey } from '@/lib/deals/priority';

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
  /** Months the value covers (a scenario's term or the model's horizon). */
  valueMonths: number | null;
  probability: number;
  weighted: number;
  closeDate: string | null;
  closePast: boolean;
  nextAction: string | null;
  nextActionDue: string | null;
  overdue: boolean;
  daysInStage: number;
  stalled: boolean;
  costConfirmed: number | null;
  updated: string;
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const daysUntil = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);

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

export function DealList({ deals, customers, resellers, owners, canSeeAll, preselectParty }: { deals: DealRow[]; customers: { id: string; name: string }[]; resellers: { id: string; name: string }[]; owners: { id: string; name: string }[]; canSeeAll: boolean; preselectParty?: string }) {
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('open');
  const [structure, setStructure] = useState('all');
  const [owner, setOwner] = useState('all');
  const [period, setPeriod] = useState('any');
  const [sort, setSort] = useState<SortKey>('priority');
  const [attention, setAttention] = useState(false);
  const [creating, setCreating] = useState(!!preselectParty);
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
        (!attention || needsAttention(d)) &&
        (!q || [d.customerName, d.title, d.reference].some((s) => s.toLowerCase().includes(q))),
    );
    const cmp = { priority: comparePriority, closing: compareClosing, value: (a: DealRow, b: DealRow) => b.tcv - a.tcv, updated: (a: DealRow, b: DealRow) => b.updated.localeCompare(a.updated), customer: (a: DealRow, b: DealRow) => a.customerName.localeCompare(b.customerName) }[sort];
    return [...rows].sort(cmp);
  }, [deals, query, stage, structure, owner, period, sort, attention]);
  const filtered = stage !== 'open' || structure !== 'all' || owner !== 'all' || period !== 'any' || query !== '' || attention;
  // Summary of the open deals in view (ignoring the attention filter, so the count stays put when it's on).
  const summary = useMemo(() => {
    const open = deals.filter((d) => isOpen(d.stage) && (owner === 'all' || (owner === 'mine' ? d.mine : d.ownerId === owner)));
    const soon = open.filter((d) => d.closeDate && !d.closePast && daysUntil(d.closeDate) <= 30);
    return {
      count: open.length,
      value: open.reduce((t, d) => t + d.tcv, 0),
      weighted: open.reduce((t, d) => t + d.weighted, 0),
      soon: soon.length,
      soonWeighted: soon.reduce((t, d) => t + d.weighted, 0),
      attention: open.filter(needsAttention).length,
    };
  }, [deals, owner]);
  const maxWeighted = Math.max(1, ...visible.map((d) => d.weighted));
  const reset = () => {
    setQuery('');
    setStage('open');
    setStructure('all');
    setOwner('all');
    setPeriod('any');
    setAttention(false);
  };

  const sheet = (
    <Sheet open={creating} onClose={() => setCreating(false)} title="New deal" subtitle="You can add more scenarios once it’s created.">
      {creating ? <NewDealForm customers={customers} resellers={resellers} preselect={preselectParty} onCancel={() => setCreating(false)} /> : null}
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
        <div className="flex w-full min-w-0 md:w-auto md:flex-1">
          <SearchField value={query} onChange={setQuery} placeholder="Search customer, title or reference" label="Search deals" />
        </div>
        <Link href="/deals/import" className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-semibold text-accent hover:bg-separator">
          <FileUp className="size-4" aria-hidden /> From a document
        </Link>
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden /> New deal
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryTile label={`Open pipeline · ${summary.count} deals`} value={formatRandCompact(summary.value)} />
        <SummaryTile label="Weighted by stage" value={formatRandCompact(summary.weighted)} detail="value × win probability" />
        <SummaryTile label="Closing in 30 days" value={String(summary.soon)} detail={summary.soon ? `${formatRandCompact(summary.soonWeighted)} weighted` : 'none dated'} />
        <button
          type="button"
          aria-pressed={attention}
          onClick={() => {
            setAttention((a) => !a);
            if (!isOpen(stage) && stage !== 'open') setStage('open');
          }}
          className={cn('rounded-[var(--radius-card)] p-4 text-left shadow-card transition-colors', attention ? 'bg-negative-soft ring-2 ring-negative' : 'bg-surface hover:bg-surface-2')}
        >
          <div className="text-footnote text-label-2">Needs attention</div>
          <div className={cn('num mt-0.5 text-title-2 font-semibold', summary.attention ? 'text-negative' : 'text-label')}>{summary.attention}</div>
          <div className="text-footnote text-label-2">{attention ? 'Showing these only' : 'Overdue, stalled or no next step'}</div>
        </button>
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
          <option value="priority">Priority (weighted value)</option>
          <option value="closing">Closing soonest</option>
          <option value="value">Highest value</option>
          <option value="updated">Recently updated</option>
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
              <DealRowItem d={d} share={d.weighted / maxWeighted} />
            </li>
          ))}
        </ul>
      </div>
      {sheet}
    </div>
  );
}

function NewDealForm({ customers, resellers, preselect, onCancel }: { customers: { id: string; name: string }[]; resellers: { id: string; name: string }[]; preselect?: string; onCancel: () => void }) {
  const [party, setParty] = useState(preselect ?? '');
  const [state, action, pending] = useActionState<FormState & { id?: string }, FormData>(createDeal, {});
  const [type, setType] = useState<'RENTAL' | 'SALE' | 'CUSTOM'>('RENTAL');
  const router = useRouter();
  useEffect(() => {
    if (state.ok && state.id) router.push(`/deals/${state.id}`);
  }, [state, router]);
  const e = state.fieldErrors ?? {};
  if (customers.length === 0 && resellers.length === 0)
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
      <PartyPicker id="party" name="party" value={party} onChange={setParty} customers={customers} resellers={resellers} error={e.party} />
      {party.startsWith('r:') ? <EndUserField name="endUserReference" /> : null}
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

function SummaryTile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
      <div className="text-footnote text-label-2">{label}</div>
      <div className="num mt-0.5 text-title-2 font-semibold">{value}</div>
      {detail ? <div className="text-footnote text-label-2">{detail}</div> : null}
    </div>
  );
}

/** How far through the sales process a deal is: one segment per stage, Lead to Signed. */
function StageMeter({ stage, tone }: { stage: string; tone: DealRow['stageTone'] }) {
  const step = stageStep(stage);
  const fill = tone === 'negative' ? 'bg-negative' : tone === 'positive' ? 'bg-positive' : 'bg-accent';
  return (
    <span className="flex items-center gap-[3px]" role="img" aria-label={step ? `Stage ${step} of ${STAGE_ORDER.length}` : 'Closed'}>
      {STAGE_ORDER.map((_, i) => (
        <span key={i} className={cn('h-1.5 w-3 rounded-full', step && i < step ? fill : 'bg-separator')} />
      ))}
    </span>
  );
}

function DealRowItem({ d, share }: { d: DealRow; share: number }) {
  const open = isOpen(d.stage);
  const flags = flagsFor(d);
  const urgent = flags.some((f) => f.tone === 'negative');
  const closeIn = d.closeDate ? daysUntil(d.closeDate) : null;
  return (
    <Link href={`/deals/${d.id}`} className={cn('relative flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-surface-2 md:flex-row md:gap-4 md:px-5', !open && 'opacity-70')}>
      {/* Left edge: red when something is overdue, amber when it needs a look. */}
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-1', urgent ? 'bg-negative' : flags.length ? 'bg-caution' : 'bg-transparent')} />
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="block">
          <span className="block truncate text-body font-semibold">{d.customerName}</span>
          <span className="block truncate text-footnote text-label-2">
            {d.title} · {d.reference}
            {d.version > 1 ? ` v${d.version}` : ''} · {d.ownerName}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <Badge tone={d.stageTone}>{d.stageLabel}</Badge>
          <StageMeter stage={d.stage} tone={d.stageTone} />
          <span className="text-footnote text-label-2">{d.structure}</span>
          {flags.map((f) => (
            <span key={f.key} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-medium', f.tone === 'negative' ? 'bg-negative-soft text-negative' : 'bg-caution-soft text-caution')}>
              {f.tone === 'negative' ? <AlertTriangle className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
              {f.label}
            </span>
          ))}
        </span>
        {open && d.nextAction ? (
          <span className={cn('flex items-start gap-1.5 text-footnote', d.overdue ? 'text-negative' : 'text-label-2')}>
            <ArrowRight className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span className="line-clamp-2">
              {d.nextAction}
              {d.nextActionDue ? <span className="font-medium"> · due {shortDate(d.nextActionDue)}</span> : null}
            </span>
          </span>
        ) : null}
      </span>
      <span className="grid shrink-0 grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 md:flex md:w-48 md:flex-col md:items-end md:gap-1 md:text-right">
        <span className="num text-title-3 font-semibold">{d.tcv > 0 ? formatRandCompact(d.tcv) : '—'}</span>
        <span className="text-caption text-label-2">{d.tcv > 0 ? (d.valueMonths ? `value over ${d.valueMonths} months` : 'estimated value') : 'not valued yet'}</span>
        {open && d.tcv > 0 ? (
          <>
            <span className="col-span-2 mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Weighted value ${formatRandCompact(d.weighted)}`}>
              <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(2, share * 100)}%` }} />
            </span>
            <span className="num text-caption text-label-2">
              {formatRandCompact(d.weighted)} weighted · {Math.round(d.probability * 100)}%
            </span>
          </>
        ) : null}
        {open ? (
          <span className={cn('mt-0.5 inline-flex items-center gap-1 text-caption', d.closePast ? 'font-medium text-negative' : closeIn !== null && closeIn <= 30 ? 'font-medium text-caution' : 'text-label-2')}>
            <CalendarClock className="size-3" aria-hidden />
            {d.closeDate ? `${d.closePast ? 'Was due' : 'Closes'} ${shortDate(d.closeDate)}` : 'No close date'}
          </span>
        ) : null}
      </span>
      <ChevronRight className="hidden size-4 shrink-0 self-center text-label-3 md:block" aria-hidden />
    </Link>
  );
}
