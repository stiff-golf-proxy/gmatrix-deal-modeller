'use client';

import { AlertTriangle, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { MrrChart } from '@/components/portfolio/MrrChart';
import { PageHeader } from '@/components/shell/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { formatNumber, formatPercent, formatRand, formatRandCompact } from '@/lib/format';
import { PERIODS } from '@/lib/resellers/performance';
import { FLAG_LABEL, STATUS_LABEL, statusTone } from './labels';
import { DetailsPanel, DocumentsPanel, NotesPanel, PricesPanel } from './ResellerPanels';
import type { DealData, ProfileProps } from './types';

const TAB_LABEL: Record<ProfileProps['tab'], string> = { performance: 'Performance', details: 'Details', prices: 'Price list', documents: 'Agreements & documents', deals: 'Deals', notes: 'Notes' };
const pct = (v: number | null) => formatPercent(v, 0);
const dateLabel = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-ZA', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export function ResellerProfile(p: ProfileProps) {
  const r = p.reseller;
  const docAlerts = p.documents.filter((d) => d.expiry === 'expired' || d.expiry === 'due_30' || d.expiry === 'due_60').length;
  return (
    <>
      <PageHeader
        width="max-w-6xl"
        back={{ href: '/resellers', label: 'Resellers' }}
        title={r.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{[r.tradingName ? r.registeredName : null, r.region, r.accountManager ? `Managed by ${r.accountManager}` : 'No account manager'].filter(Boolean).join(' · ')}</span>
            <Badge tone={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
            {r.agreementState === 'renewal_due' ? <Badge tone="caution">Agreement ends {dateLabel(r.agreementEnd)} — renewal due</Badge> : null}
            {r.agreementState === 'expired' ? <Badge tone="negative">Agreement ended {dateLabel(r.agreementEnd)}</Badge> : null}
          </span>
        }
        actions={
          r.status !== 'TERMINATED' ? (
            <Link href={`/deals?reseller=${r.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text hover:bg-accent-hover">
              <Plus className="size-4" aria-hidden /> New deal
            </Link>
          ) : null
        }
      />
      <div className="mx-auto max-w-6xl space-y-6 pb-12">
        <nav aria-label="Reseller sections" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <ul className="flex gap-1 border-b border-separator">
            {(Object.keys(TAB_LABEL) as ProfileProps['tab'][]).map((t) => (
              <li key={t}>
                <Link
                  href={`/resellers/${r.id}?tab=${t}${t === 'performance' ? `&period=${p.period}` : ''}`}
                  scroll={false}
                  aria-current={p.tab === t ? 'page' : undefined}
                  className={cn('-mb-px flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-subhead font-medium', p.tab === t ? 'border-accent text-label' : 'border-transparent text-label-2 hover:text-label')}
                >
                  {TAB_LABEL[t]}
                  {t === 'documents' && docAlerts ? <span className="rounded-full bg-caution-soft px-1.5 text-caption font-semibold text-caution">{docAlerts}</span> : null}
                  {t === 'deals' ? <span className="text-caption text-label-2">{p.deals.length}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {p.tab === 'performance' ? <Performance {...p} /> : null}
        {p.tab === 'details' ? <DetailsPanel {...p} /> : null}
        {p.tab === 'prices' ? <PricesPanel {...p} /> : null}
        {p.tab === 'documents' ? <DocumentsPanel {...p} /> : null}
        {p.tab === 'deals' ? <Deals deals={p.deals} /> : null}
        {p.tab === 'notes' ? <NotesPanel {...p} /> : null}
      </div>
    </>
  );
}

function Tile({ label, value, detail, children }: { label: string; value: React.ReactNode; detail?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
      <span className="text-footnote font-medium text-label-2">{label}</span>
      <span className="num text-title-2 font-semibold">{value}</span>
      {children}
      {detail ? <span className="text-footnote text-label-2">{detail}</span> : null}
    </div>
  );
}

function Progress({ value, label }: { value: number | null; label: string }) {
  if (value === null) return null;
  const v = Math.min(1, value);
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full', value >= 1 ? 'bg-positive' : 'bg-[var(--series-annuity)]')} style={{ width: `${v * 100}%` }} />
    </div>
  );
}

function Performance(p: ProfileProps) {
  const router = useRouter();
  const [, start] = useTransition();
  const x = p.perf;
  const t = x.targets;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl label="Period" value={p.period} onChange={(v) => start(() => router.push(`/resellers/${p.reseller.id}?tab=performance&period=${v}`, { scroll: false }))} segments={PERIODS.map((q) => ({ value: q.key, label: q.label }))} />
        <span className="text-footnote text-label-2">Deals signed in the period, at full contract value.</span>
      </div>
      {x.flags.length ? (
        <div className="flex flex-wrap gap-2">
          {x.flags.map((f) => (
            <span key={f} className="inline-flex items-center gap-1 rounded-full bg-caution-soft px-2.5 py-1 text-footnote font-semibold text-caution">
              <AlertTriangle className="size-3.5" aria-hidden /> {FLAG_LABEL[f]}
            </span>
          ))}
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Annuity share of revenue" value={pct(x.annuityShare)} detail={x.prevAnnuityShare !== null ? `Previous period ${pct(x.prevAnnuityShare)} · of GP ${pct(x.annuityGpShare)}` : `Of gross profit ${pct(x.annuityGpShare)}`} />
        <Tile label="Monthly recurring revenue in force" value={formatRand(x.mrrBook)} detail={t.annuityTarget ? `${pct(t.annuityPct)} of the ${formatRand(t.annuityTarget)} target` : 'No annuity target set'}>
          <Progress value={t.annuityPct} label="Annuity target progress" />
        </Tile>
        <Tile label="Units in the last 12 months" value={formatNumber(t.units12m)} detail={t.volumeTarget ? `${pct(t.volumePct)} of the ${formatNumber(t.volumeTarget)}-unit annual target` : 'No volume target set'}>
          <Progress value={t.volumePct} label="Volume target progress" />
        </Tile>
        <Tile label="Share of overhead coverage" value={pct(x.coverage.share)} detail={`${formatRand(x.coverage.amount)} a month towards overheads today`} />
      </div>

      <section className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[560px] text-subhead">
          <caption className="px-5 pb-1 pt-4 text-left text-headline font-semibold">
            Revenue and gross profit
            <span className="block text-footnote font-normal text-label-2">{x.bookings} deal{x.bookings === 1 ? '' : 's'} signed{x.avgDealSize !== null ? ` · average ${formatRand(x.avgDealSize)}` : ''}</span>
          </caption>
          <thead className="border-b border-separator text-footnote text-label-2">
            <tr>
              <th scope="col" className="px-5 py-2.5 text-left font-medium"><span className="sr-only">Measure</span></th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium"><span className="mr-1.5 inline-block size-2 rounded-[2px] bg-[var(--series-hardware)]" aria-hidden />Hardware</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium"><span className="mr-1.5 inline-block size-2 rounded-[2px] bg-[var(--series-annuity)]" aria-hidden />Annuity</th>
              <th scope="col" className="px-5 py-2.5 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            <tr>
              <th scope="row" className="px-5 py-2.5 text-left font-normal">Revenue</th>
              <td className="num px-3 text-right">{formatRand(x.revenue.hardware)}</td>
              <td className="num px-3 text-right">{formatRand(x.revenue.annuity)}</td>
              <td className="num px-5 text-right font-semibold">{formatRand(x.revenue.total)}</td>
            </tr>
            <tr>
              <th scope="row" className="px-5 py-2.5 text-left font-normal">Gross profit</th>
              <td className="num px-3 text-right">{formatRand(x.gp.hardware)}</td>
              <td className="num px-3 text-right">{formatRand(x.gp.annuity)}</td>
              <td className="num px-5 text-right font-semibold">{formatRand(x.gp.total)}</td>
            </tr>
            <tr>
              <th scope="row" className="px-5 py-2.5 text-left font-normal">GP margin</th>
              <td className="num px-3 text-right">{pct(x.margin.hardware)}</td>
              <td className="num px-3 text-right">{pct(x.margin.annuity)}</td>
              <td className="num px-5 text-right font-semibold">{pct(x.margin.total)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
          <h2 className="text-headline font-semibold">Monthly recurring revenue in force</h2>
          <p className="mb-2 text-footnote text-label-2">Last 12 months, contracts signed through this reseller.</p>
          <MrrChart data={x.trend.map((m) => ({ ...m, label: monthLabel(m.month) }))} today={x.trend.at(-1)!.month} />
        </section>
        <section className="space-y-0 overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
          {[
            ['Units sold (sale / custom)', formatNumber(x.units.sold)],
            ['Units on annuity (rental)', formatNumber(x.units.onAnnuity)],
            ['Rental · sale · custom deals', `${x.mix.rental} · ${x.mix.sale} · ${x.mix.custom}`],
            ['MRR signed in the period', formatRand(x.mrrBooked)],
            ['Win rate (proposed → signed)', x.winRate === null ? '—' : `${pct(x.winRate)} of ${x.closed}`],
            ['Lapses in the period', x.lapses.count ? `${x.lapses.count} · ${formatRandCompact(x.lapses.mrr)}/mo lost` : 'None'],
            ['Last activity', x.lastActivityAt ? new Date(x.lastActivityAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No deals yet'],
          ].map(([k, v]) => (
            <div key={k} className="flex min-h-11 items-center justify-between gap-3 px-5 py-2.5">
              <span className="text-subhead text-label-2">{k}</span>
              <span className="num text-right text-subhead font-medium">{v}</span>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

function Deals({ deals }: { deals: DealData[] }) {
  if (!deals.length) return <p className="rounded-[var(--radius-card)] bg-surface p-8 text-center text-subhead text-label-2 shadow-card">No deals through this reseller yet. Use New deal to model one at their prices.</p>;
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
      <table className="w-full min-w-[760px] text-subhead">
        <caption className="sr-only">Deals with this reseller</caption>
        <thead className="border-b border-separator text-footnote text-label-2">
          <tr>
            <th scope="col" className="px-4 py-2.5 text-left font-medium">Deal</th>
            <th scope="col" className="px-3 py-2.5 text-left font-medium">End user</th>
            <th scope="col" className="px-3 py-2.5 text-left font-medium">Stage</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Hardware</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">MRR</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">Value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-separator">
          {deals.map((d) => (
            <tr key={d.id} className="hover:bg-surface-2">
              <td className="px-4 py-2.5">
                <Link href={`/deals/${d.id}`} className="font-medium hover:text-accent">
                  {d.title}
                </Link>
                <span className="block text-caption text-label-2">
                  {d.reference} · {d.owner} · {d.structure ? { SALE: 'Sale', RENTAL: 'Rental', CUSTOM: 'Custom' }[d.structure] : 'Estimate'}
                </span>
              </td>
              <td className="px-3 py-2.5 text-label-2">{d.endUser ?? '—'}</td>
              <td className="px-3 py-2.5">
                <Badge tone={d.stageTone}>{d.stage}</Badge>
              </td>
              <td className="num px-3 py-2.5 text-right">{formatRand(d.hardware)}</td>
              <td className="num px-3 py-2.5 text-right">{formatRand(d.mrr)}</td>
              <td className="num px-4 py-2.5 text-right">{formatRand(d.tcv)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
