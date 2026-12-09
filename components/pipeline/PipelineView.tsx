'use client';

import { ContributionCard } from '@/components/insights/ContributionCard';
import type { ContributionData } from '@/lib/insights/contributionsData';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CalendarClock, Clock, FileUp, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { updateDealStage } from '@/app/actions/deals';
import { quickAddOpportunity } from '@/app/actions/pipeline';
import { FormError } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { SearchField } from '@/components/ui/SearchField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { formatPercent, formatRand, formatRandCompact } from '@/lib/format';
import type { PipelineData, PipelineRow } from '@/lib/insights/pipeline';
import { EndUserField, PartyPicker } from '@/components/deals/PartyPicker';
import { ForecastChart } from './ForecastChart';

const BOARD_STAGES = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH'] as const;
const MANUAL = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION'] as const;
const STAGE_LABEL: Record<string, string> = { LEAD: 'Lead', QUALIFIED: 'Qualified', MODELLING: 'Modelling', PROPOSED: 'Proposed', NEGOTIATION: 'Negotiation', AWAITING_APPROVAL: 'Awaiting approval', APPROVED: 'Approved', SENT_TO_DRAFTSMITH: 'Sent to DraftSmith', LOST: 'Lost' };
const LOST_REASONS = [
  ['PRICE', 'Price'],
  ['COMPETITOR', 'Competitor'],
  ['NO_BUDGET', 'No budget'],
  ['TIMING', 'Timing'],
  ['OTHER', 'Other'],
] as const;
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-ZA', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const dateLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) : '—');
const selCls = 'min-h-11 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead text-label';

export function PipelineView({ data, contributions, customers, resellers }: { data: PipelineData; contributions?: ContributionData; customers: { id: string; name: string }[]; resellers: { id: string; name: string }[] }) {
  const [view, setView] = useState<'board' | 'list' | 'forecast'>('board');
  const [rows, setRows] = useState(data.rows);
  const [notice, setNotice] = useState<string | null>(null);
  const [lostFor, setLostFor] = useState<PipelineRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [, start] = useTransition();
  const router = useRouter();
  // Follow the server after each refresh (probabilities, flags and totals are recomputed there).
  useEffect(() => setRows(data.rows), [data.rows]);

  const move = (row: PipelineRow, to: string) => {
    if (to === row.stage) return;
    if (!(MANUAL as readonly string[]).includes(to) && to !== 'LOST') {
      setNotice(`${STAGE_LABEL[to]} is set by its own step — open the deal and use ${to === 'AWAITING_APPROVAL' || to === 'APPROVED' ? 'Submit for approval' : 'Convert to Agreement'}.`);
      return;
    }
    if (to === 'LOST') return setLostFor(row);
    const prev = rows;
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, stage: to, stageLabel: STAGE_LABEL[to]!, daysInStage: 0, stalled: false } : r)));
    start(async () => {
      const r = await updateDealStage(row.id, { stage: to as (typeof MANUAL)[number] });
      if (!r.ok) {
        setRows(prev);
        setNotice(r.error);
      } else {
        setNotice(null);
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6">
      <Headline data={data} />
      {contributions ? <ContributionCard data={contributions} /> : null}

      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          label="View"
          value={view}
          onChange={setView}
          segments={[
            { value: 'board', label: 'Board' },
            { value: 'list', label: 'List' },
            { value: 'forecast', label: 'Forecast' },
          ]}
        />
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href="/deals/import" className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-semibold text-accent hover:bg-separator">
            <FileUp className="size-4" aria-hidden /> From a document
          </Link>
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden /> New opportunity
          </Button>
        </div>
      </div>
      {notice ? (
        <p role="alert" className="rounded-[var(--radius-control)] bg-caution-soft px-4 py-2.5 text-subhead">
          {notice}
        </p>
      ) : null}

      {view === 'board' ? <Board rows={rows} onMove={move} /> : null}
      {view === 'list' ? <List rows={rows} showOwner={data.viewAll} contributions={contributions} /> : null}
      {view === 'forecast' ? <Forecast data={data} /> : null}

      <LostSheet
        row={lostFor}
        onClose={() => setLostFor(null)}
        onDone={(id) => {
          setRows((rs) => rs.filter((r) => r.id !== id));
          setLostFor(null);
          router.refresh();
        }}
      />
      <Sheet open={adding} onClose={() => setAdding(false)} title="New opportunity" subtitle="A few estimates are enough. Model it properly later.">
        {adding ? <QuickAdd customers={customers} resellers={resellers} onDone={(id) => router.push(`/deals/${id}`)} /> : null}
      </Sheet>
    </div>
  );
}

function Headline({ data: d }: { data: PipelineData }) {
  const hwShare = d.total.value ? d.total.hardware / d.total.value : 0;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <span className="text-footnote font-medium text-label-2">Weighted pipeline</span>
        <span className="num text-title-2 font-semibold">{formatRand(d.weighted.value)}</span>
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Hardware ${formatPercent(hwShare, 0)}, annuity ${formatPercent(1 - hwShare, 0)} of total pipeline value`}>
          {d.total.value ? (
            <>
              <span className="bg-[var(--series-hardware)]" style={{ width: `${hwShare * 100}%` }} />
              <span className="flex-1 bg-[var(--series-annuity)]" />
            </>
          ) : null}
        </div>
        <span className="text-footnote text-label-2">
          of {formatRand(d.total.value)} total · hardware {formatRandCompact(d.total.hardware)} · annuity {formatRandCompact(d.total.annuity)}
        </span>
      </div>
      <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <span className="text-footnote font-medium text-label-2">Pipeline MRR (weighted)</span>
        <span className="num text-title-2 font-semibold">{formatRand(d.weighted.mrr)}</span>
        <span className="text-footnote text-label-2">
          {d.coverageProjected === null ? (
            <>Company overhead coverage {formatPercent(d.coverageNow, 0)} today</>
          ) : (
            <>
              Coverage {formatPercent(d.coverageNow, 0)} →{' '}
              <Link href="/" className="text-accent">
                {formatPercent(d.coverageProjected, 0)} if it closes
              </Link>
            </>
          )}
        </span>
      </div>
      <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <span className="text-footnote font-medium text-label-2">Annuity share</span>
        <span className="num text-title-2 font-semibold">{formatPercent(d.annuityShare, 0)}</span>
        <span className="text-footnote text-label-2">of pipeline value is recurring — the leading indicator</span>
      </div>
      <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <span className="text-footnote font-medium text-label-2">Last {d.periodDays} days</span>
        <span className="num text-title-2 font-semibold">{d.winRate === null ? '—' : `${formatPercent(d.winRate, 0)} won`}</span>
        <span className="text-footnote text-label-2">
          {d.closedCount ? `${d.avgCycleDays === null ? '' : d.avgCycleDays < 1 ? 'closed within a day · ' : `${Math.round(d.avgCycleDays)}-day cycle · `}${d.avgDealSize === null ? '' : `avg ${formatRandCompact(d.avgDealSize)}`}` : 'No deals closed yet'}
        </span>
      </div>
      {d.stalled || d.overdue || d.closePast ? (
        <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
          {d.stalled ? <Badge tone="caution">{d.stalled} stalled over {d.stalledDays} days</Badge> : null}
          {d.overdue ? <Badge tone="negative">{d.overdue} overdue next action{d.overdue === 1 ? '' : 's'}</Badge> : null}
          {d.closePast ? <Badge tone="negative">{d.closePast} close date{d.closePast === 1 ? '' : 's'} in the past</Badge> : null}
        </div>
      ) : null}
    </div>
  );
}

function Flags({ r }: { r: PipelineRow }) {
  return (
    <span className="flex flex-wrap gap-1">
      {r.stalled ? (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-caution-soft px-1.5 text-caption font-semibold text-caution">
          <Clock className="size-3" aria-hidden /> {r.daysInStage}d
        </span>
      ) : null}
      {r.closePast ? (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-negative-soft px-1.5 text-caption font-semibold text-negative">
          <CalendarClock className="size-3" aria-hidden /> Date passed
        </span>
      ) : null}
      {r.overdue ? (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-negative-soft px-1.5 text-caption font-semibold text-negative">
          <AlertTriangle className="size-3" aria-hidden /> Action overdue
        </span>
      ) : null}
    </span>
  );
}

function Board({ rows, onMove }: { rows: PipelineRow[]; onMove: (r: PipelineRow, to: string) => void }) {
  const reduce = useReducedMotion();
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 md:-mx-8 md:px-8">
      <div className="grid auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3">
        {BOARD_STAGES.map((stage) => {
          const col = rows.filter((r) => r.stage === stage);
          const workflow = !(MANUAL as readonly string[]).includes(stage);
          return (
            <section
              key={stage}
              aria-label={STAGE_LABEL[stage]}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(stage);
              }}
              onDragLeave={() => setOver((o) => (o === stage ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const r = rows.find((x) => x.id === dragId);
                if (r) onMove(r, stage);
                setDragId(null);
              }}
              className={cn('flex min-h-72 flex-col gap-2 rounded-[var(--radius-card)] bg-surface-2 p-2 transition-colors', over === stage && (workflow ? 'ring-2 ring-caution' : 'ring-2 ring-accent'))}
            >
              <header className="flex items-baseline justify-between px-1.5 pt-1">
                <h3 className="text-footnote font-semibold text-label-2">{STAGE_LABEL[stage]}</h3>
                <span className="num text-caption text-label-2">
                  {col.length} · {formatRandCompact(col.reduce((s, r) => s + r.tcv, 0))}
                </span>
              </header>
              {col.map((r) => (
                <motion.article
                  key={r.id}
                  layout={!reduce}
                  layoutId={reduce ? undefined : r.id}
                  transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  draggable
                  onDragStart={() => setDragId(r.id)}
                  onDragEnd={() => setDragId(null)}
                  className={cn('cursor-grab space-y-1.5 rounded-[12px] bg-surface p-3 shadow-card active:cursor-grabbing', dragId === r.id && 'rotate-1 opacity-70 shadow-sheet')}
                >
                  <Link href={`/deals/${r.id}`} className="block truncate text-subhead font-semibold hover:text-accent">
                    {r.customer}
                  </Link>
                  <div className="num flex justify-between text-footnote text-label-2">
                    <span>{formatRandCompact(r.tcv)}</span>
                    <span>{formatRand(r.mrr)}/mo</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-caption text-label-2">
                    <span>
                      {r.structure ? (r.structure === 'SALE' ? 'Sale' : r.structure === 'RENTAL' ? 'Rental' : 'Custom') : 'Estimate'} · close {dateLabel(r.closeDate)}
                    </span>
                  </div>
                  <Flags r={r} />
                  <label className="sr-only" htmlFor={`move-${r.id}`}>
                    Move {r.customer} to stage
                  </label>
                  <select id={`move-${r.id}`} value={r.stage} onChange={(e) => onMove(r, e.target.value)} className="mt-1 min-h-9 w-full rounded-[8px] bg-surface-2 px-2 text-caption text-label-2">
                    {[...BOARD_STAGES, 'LOST'].map((s) => (
                      <option key={s} value={s} disabled={s !== r.stage && s !== 'LOST' && !(MANUAL as readonly string[]).includes(s)}>
                        {s === r.stage ? `Stage: ${STAGE_LABEL[s]}` : `Move to ${STAGE_LABEL[s]}`}
                      </option>
                    ))}
                  </select>
                </motion.article>
              ))}
              {col.length === 0 ? <p className="px-1.5 py-6 text-center text-caption text-label-3">{workflow ? 'Set by its workflow' : 'Drop a deal here'}</p> : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

type SortKey = 'close' | 'value' | 'mrr' | 'customer' | 'stage';

/** Pillar filter value for each deal: the pillars and sub-sets it is allocated to, or International / not allocated. */
function pillarIndex(contributions?: ContributionData) {
  const byDeal = new Map<string, Set<string>>();
  if (!contributions) return { byDeal, options: [] as { value: string; label: string }[] };
  const parentOf = new Map(contributions.pillars.flatMap((p) => p.subsets.map((s) => [s.id, p.id] as const)));
  const used = new Set<string>();
  for (const d of contributions.deals) {
    const keys = new Set<string>();
    const a = d.allocation;
    if (!a || !a.lines.length) keys.add('none');
    else if (a.scope === 'INTERNATIONAL') keys.add('intl');
    else
      for (const l of a.lines) {
        const parent = parentOf.get(l.key);
        keys.add(`p:${parent ?? l.key}`);
        if (parent) keys.add(`s:${l.key}`);
      }
    keys.forEach((k) => used.add(k));
    byDeal.set(d.id, keys);
  }
  const options: { value: string; label: string }[] = [];
  for (const p of contributions.pillars) {
    if (p.archived && !used.has(`p:${p.id}`)) continue;
    options.push({ value: `p:${p.id}`, label: p.archived ? `${p.name} (archived)` : p.name });
    for (const s of p.subsets) if (!s.archived || used.has(`s:${s.id}`)) options.push({ value: `s:${s.id}`, label: `\u2003${s.name}${s.archived ? ' (archived)' : ''}` });
  }
  options.push({ value: 'intl', label: 'International' }, { value: 'none', label: 'Not allocated' });
  return { byDeal, options };
}

function List({ rows, showOwner, contributions }: { rows: PipelineRow[]; showOwner: boolean; contributions?: ContributionData }) {
  const [q, setQ] = useState('');
  const [pillar, setPillar] = useState('all');
  const pillars = useMemo(() => pillarIndex(contributions), [contributions]);
  const [stage, setStage] = useState('all');
  const [owner, setOwner] = useState('all');
  const [channel, setChannel] = useState('all');
  const [structure, setStructure] = useState('all');
  const [month, setMonth] = useState('all');
  const [sort, setSort] = useState<SortKey>('close');
  const owners = [...new Map(rows.map((r) => [r.ownerId, r.owner])).entries()];
  const channels = [...new Set(rows.map((r) => r.channel))];
  const months = [...new Set(rows.map((r) => r.closeMonth).filter((m): m is string => !!m))].sort();
  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    const rs = rows.filter((r) => (stage === 'all' || r.stage === stage) && (owner === 'all' || r.ownerId === owner) && (channel === 'all' || r.channel === channel) && (structure === 'all' || (structure === 'ESTIMATE' ? !r.structure : r.structure === structure)) && (month === 'all' || r.closeMonth === month) && (pillar === 'all' || (pillars.byDeal.get(r.id)?.has(pillar) ?? pillar === 'none')) && (!t || [r.customer, r.reference, r.title].some((s) => s.toLowerCase().includes(t))));
    const order = BOARD_STAGES as readonly string[];
    return [...rs].sort((a, b) => (sort === 'value' ? b.tcv - a.tcv : sort === 'mrr' ? b.mrr - a.mrr : sort === 'customer' ? a.customer.localeCompare(b.customer) : sort === 'stage' ? order.indexOf(a.stage) - order.indexOf(b.stage) : (a.closeDate ?? '9999').localeCompare(b.closeDate ?? '9999')));
  }, [rows, q, stage, owner, channel, structure, month, pillar, pillars, sort]);
  const th = (key: SortKey, label: string, right = false) => (
    <th scope="col" aria-sort={sort === key ? (key === 'customer' || key === 'close' || key === 'stage' ? 'ascending' : 'descending') : 'none'} className={cn('px-3 py-2.5 font-medium', right ? 'text-right' : 'text-left')}>
      <button type="button" onClick={() => setSort(key)} className={cn('min-h-8', sort === key && 'text-label')}>
        {label}
      </button>
    </th>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-64 flex-1">
          <SearchField value={q} onChange={setQ} placeholder="Search customer or reference" label="Search pipeline" />
        </div>
        <select aria-label="Stage" className={selCls} value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="all">All stages</option>
          {BOARD_STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </select>
        {showOwner ? (
          <select aria-label="Owner" className={selCls} value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="all">Everyone</option>
            {owners.map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        ) : null}
        <select aria-label="Channel" className={selCls} value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="all">All channels</option>
          {channels.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {pillars.options.length ? (
          <select aria-label="Pillar" className={cn(selCls, 'max-w-60')} value={pillar} onChange={(e) => setPillar(e.target.value)}>
            <option value="all">All pillars</option>
            {pillars.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ) : null}
        <select aria-label="Structure" className={selCls} value={structure} onChange={(e) => setStructure(e.target.value)}>
          <option value="all">Any structure</option>
          <option value="SALE">Sale</option>
          <option value="RENTAL">Rental</option>
          <option value="CUSTOM">Custom</option>
          <option value="ESTIMATE">Not modelled</option>
        </select>
        <select aria-label="Close month" className={selCls} value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="all">Any close month</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[860px] text-subhead">
          <caption className="sr-only">Open opportunities</caption>
          <thead className="border-b border-separator text-footnote text-label-2">
            <tr>
              {th('customer', 'Customer')}
              {th('stage', 'Stage')}
              {th('close', 'Close')}
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Hardware</th>
              {th('mrr', 'MRR', true)}
              {th('value', 'Value', true)}
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Prob.</th>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Next action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {visible.map((r) => (
              <tr key={r.id} className="hover:bg-surface-2">
                <td className="px-3 py-2.5">
                  <Link href={`/deals/${r.id}`} className="font-medium hover:text-accent">
                    {r.customer}
                  </Link>
                  <span className="block text-caption text-label-2">
                    {r.reference} · {r.channel}
                    {showOwner ? ` · ${r.owner}` : ''}
                    {r.modelled ? '' : ' · estimate'}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  {r.stageLabel}
                  <span className="block text-caption text-label-2">{r.daysInStage} days</span>
                </td>
                <td className="px-3 py-2.5">
                  {dateLabel(r.closeDate)}
                  <Flags r={{ ...r, overdue: false, stalled: false }} />
                </td>
                <td className="num px-3 py-2.5 text-right">{formatRand(r.hardware)}</td>
                <td className="num px-3 py-2.5 text-right">{formatRand(r.mrr)}</td>
                <td className="num px-3 py-2.5 text-right">{formatRand(r.tcv)}</td>
                <td className="num px-3 py-2.5 text-right">
                  {formatPercent(r.probability, 0)}
                  {r.probabilityOverridden ? '*' : ''}
                </td>
                <td className="px-3 py-2.5">
                  <span className={cn('block max-w-56 truncate', r.overdue && 'text-negative')}>{r.nextAction ?? '—'}</span>
                  {r.nextActionDue ? <span className={cn('text-caption', r.overdue ? 'text-negative' : 'text-label-2')}>{r.overdue ? 'Overdue · ' : 'Due '}{dateLabel(r.nextActionDue)}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 ? <p className="px-4 py-8 text-center text-subhead text-label-2">No opportunities match.</p> : null}
      </div>
      <p className="px-1 text-footnote text-label-2">* probability set on the deal instead of the stage default.</p>
    </div>
  );
}

function Forecast({ data: d }: { data: PipelineData }) {
  return (
    <div className="space-y-4">
      <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <h2 className="text-headline font-semibold">New monthly recurring revenue by expected close</h2>
        <p className="mb-2 text-footnote text-label-2">Next 12 months. Weighted uses each deal’s probability.</p>
        <ForecastChart data={d.forecast.map((f) => ({ label: monthLabel(f.month), mrr: f.mrr, mrrW: f.mrrW }))} />
      </section>
      <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[760px] text-subhead">
          <caption className="sr-only">Forecast by month</caption>
          <thead className="border-b border-separator text-footnote text-label-2">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Month</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Deals</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Hardware</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">weighted</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">MRR</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">weighted</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Gross profit</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">weighted</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {d.forecast.map((f) => (
              <tr key={f.month} className={f.count ? '' : 'text-label-2'}>
                <th scope="row" className="px-3 py-2 text-left font-normal">{monthLabel(f.month)}</th>
                <td className="num px-3 py-2 text-right">{f.count}</td>
                <td className="num px-3 py-2 text-right">{formatRand(f.hardware)}</td>
                <td className="num px-3 py-2 text-right text-label-2">{formatRand(f.hardwareW)}</td>
                <td className="num px-3 py-2 text-right">{formatRand(f.mrr)}</td>
                <td className="num px-3 py-2 text-right text-label-2">{formatRand(f.mrrW)}</td>
                <td className="num px-3 py-2 text-right">{formatRand(f.gp)}</td>
                <td className="num px-3 py-2 text-right text-label-2">{formatRand(f.gpW)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.undated ? <p className="px-1 text-footnote text-caution">{d.undated} open deal{d.undated === 1 ? ' has' : 's have'} no close date in the next 12 months (or one in the past) and aren’t in the forecast.</p> : null}
    </div>
  );
}

function LostSheet({ row, onClose, onDone }: { row: PipelineRow | null; onClose: () => void; onDone: (id: string) => void }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Sheet open={!!row} onClose={onClose} title={`Mark ${row?.customer ?? ''} as lost`} subtitle="A reason is required — it feeds win/loss reporting.">
      {row ? (
        <div className="space-y-4">
          <div>
            <label htmlFor="lost-reason" className="mb-1 block px-1 text-footnote font-medium text-label-2">
              Why was it lost?
            </label>
            <select id="lost-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body">
              <option value="" disabled>
                Choose a reason
              </option>
              {LOST_REASONS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lost-note" className="mb-1 block px-1 text-footnote font-medium text-label-2">
              Note (optional)
            </label>
            <input id="lost-note" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body" />
          </div>
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!reason}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await updateDealStage(row.id, { stage: 'LOST', lostReason: reason as 'PRICE', lostReasonNote: note || undefined });
                  if (!r.ok) return setError(r.error);
                  onDone(row.id);
                })
              }
            >
              Mark as lost
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

function QuickAdd({ customers, resellers, onDone }: { customers: { id: string; name: string }[]; resellers: { id: string; name: string }[]; onDone: (id: string) => void }) {
  const [party, setParty] = useState<string>(customers[0] ? `c:${customers[0].id}` : '');
  const [endUser, setEndUser] = useState('');
  const [newName, setNewName] = useState('');
  const [units, setUnits] = useState(0);
  const [hw, setHw] = useState(0);
  const [mrr, setMrr] = useState(0);
  const [close, setClose] = useState(() => new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10));
  const [stage, setStage] = useState<'LEAD' | 'QUALIFIED'>('LEAD');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <PartyPicker id="qa-party" value={party} onChange={setParty} customers={customers} resellers={resellers} allowNew />
        {!party ? <input aria-label="New customer name" placeholder="Company name" value={newName} onChange={(e) => setNewName(e.target.value)} className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body" /> : null}
        {party.startsWith('r:') ? <EndUserField value={endUser} onChange={setEndUser} /> : null}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <NumberField label="Units" integer value={units} onChange={setUnits} />
        <NumberField label="Hardware value" prefix="R" decimals={0} value={hw} onChange={setHw} />
        <NumberField label="MRR" prefix="R" decimals={0} value={mrr} onChange={setMrr} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="qa-close" className="mb-1 block px-1 text-footnote font-medium text-label-2">
            Expected close
          </label>
          <input id="qa-close" type="date" value={close} onChange={(e) => setClose(e.target.value)} className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body" />
        </div>
        <div>
          <span className="mb-1 block px-1 text-footnote font-medium text-label-2">Stage</span>
          <SegmentedControl
            label="Stage"
            value={stage}
            onChange={setStage}
            segments={[
              { value: 'LEAD', label: 'Lead' },
              { value: 'QUALIFIED', label: 'Qualified' },
            ]}
          />
        </div>
      </div>
      <FormError>{error}</FormError>
      <Button
        size="lg"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await quickAddOpportunity({ party: party || null, endUserReference: endUser, newCustomerName: newName, title: '', estUnits: units, estHardwareValue: hw, estMrr: mrr, expectedCloseDate: close, stage });
            if (!r.ok) return setError(r.error);
            onDone(r.data.id);
          })
        }
      >
        Add to pipeline
      </Button>
    </div>
  );
}
