'use client';

import { AlertTriangle, Building2, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { saveReseller } from '@/app/actions/resellers';
import { FormError } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchField } from '@/components/ui/SearchField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { cn } from '@/components/ui/cn';
import { formatPercent, formatRand, formatRandCompact } from '@/lib/format';
import { PERIODS, type PerfRow, type PeriodKey, type Split } from '@/lib/resellers/performance';
import { FLAG_LABEL, STATUS_LABEL, statusTone } from './labels';
import { RevenueSplitChart } from './RevenueSplitChart';

export interface RegisterRow {
  id: string;
  name: string;
  registeredName: string;
  status: string;
  region: string | null;
  manager: string | null;
  revenue: Split;
  gp: Split;
  annuityShare: number | null;
  mrrBook: number;
  flags: PerfRow['flags'];
  agreement: 'none' | 'active' | 'renewal_due' | 'expired';
  documentsDue: number;
  documentsExpired: number;
}

const selCls = 'min-h-11 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead text-label';
const pct = (v: number | null) => formatPercent(v, 0);

export function ResellersView({ view, period, rows, league, canCreate, unmodelledSigned }: { view: 'register' | 'league'; period: PeriodKey; rows: RegisterRow[]; league: PerfRow[]; canCreate: boolean; unmodelledSigned: number }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [, start] = useTransition();
  const go = (v: string, p: string) => start(() => router.push(`/resellers?view=${v}&period=${p}`, { scroll: false }));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl label="View" value={view} onChange={(v) => go(v, period)} segments={[{ value: 'register', label: 'Register' }, { value: 'league', label: 'League table' }]} />
        <SegmentedControl label="Period" value={period} onChange={(p) => go(view, p)} segments={PERIODS.map((p) => ({ value: p.key, label: p.label }))} />
        {canCreate ? (
          <Button className="ml-auto" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden /> New reseller
          </Button>
        ) : null}
      </div>
      <p className="-mt-3 px-1 text-footnote text-label-2">
        Figures are bookings: deals signed in the period, at full contract value, split into hardware and annuity.
        {unmodelledSigned ? ` ${unmodelledSigned} signed deal${unmodelledSigned === 1 ? ' isn’t' : 's aren’t'} modelled and count as R 0.` : ''}
      </p>
      {view === 'register' ? <Register rows={rows} onAdd={canCreate ? () => setAdding(true) : undefined} /> : <League rows={league} />}
      <Sheet open={adding} onClose={() => setAdding(false)} title="New reseller" subtitle="Start with the name. Add details, terms and documents on the profile.">
        {adding ? <NewReseller onDone={(id) => router.push(`/resellers/${id}?tab=details`)} /> : null}
      </Sheet>
    </div>
  );
}

function Register({ rows, onAdd }: { rows: RegisterRow[]; onAdd?: () => void }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => (status === 'all' || r.status === status) && (!t || [r.name, r.registeredName, r.region ?? '', r.manager ?? ''].some((s) => s.toLowerCase().includes(t))));
  }, [rows, q, status]);
  if (rows.length === 0) return <EmptyState icon={Building2} title="No resellers yet" message="Add your resellers to track their terms, documents and how much annuity they bring in." action={onAdd ? <Button onClick={onAdd}>New reseller</Button> : undefined} />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <SearchField value={q} onChange={setQ} placeholder="Search name, region or manager" label="Search resellers" />
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={selCls}>
          <option value="all">Any status</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[880px] text-subhead">
          <caption className="sr-only">Reseller register</caption>
          <thead className="border-b border-separator text-footnote text-label-2">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-left font-medium">Reseller</th>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Status</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Revenue</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Gross profit</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Annuity income</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Annuity share</th>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Attention</th>
              <th scope="col" className="w-8"><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {visible.map((r) => (
              <tr key={r.id} className="group relative hover:bg-surface-2">
                <td className="px-4 py-3">
                  <Link href={`/resellers/${r.id}`} className="font-medium after:absolute after:inset-0 group-hover:text-accent">
                    {r.name}
                  </Link>
                  <span className="block text-caption text-label-2">{[r.region, r.manager].filter(Boolean).join(' · ') || 'No region or manager'}</span>
                </td>
                <td className="px-3 py-3">
                  <Badge tone={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
                </td>
                <td className="num px-3 py-3 text-right">{formatRand(r.revenue.total)}</td>
                <td className="num px-3 py-3 text-right">{formatRand(r.gp.total)}</td>
                <td className="num px-3 py-3 text-right">{formatRand(r.revenue.annuity)}</td>
                <td className="num px-3 py-3 text-right">{pct(r.annuityShare)}</td>
                <td className="px-3 py-3">
                  <span className="flex flex-wrap gap-1">
                    {r.agreement === 'renewal_due' ? <Badge tone="caution">Renewal due</Badge> : null}
                    {r.agreement === 'expired' ? <Badge tone="negative">Agreement expired</Badge> : null}
                    {r.documentsExpired ? <Badge tone="negative">{r.documentsExpired} document{r.documentsExpired === 1 ? '' : 's'} expired</Badge> : r.documentsDue ? <Badge tone="caution">{r.documentsDue} document{r.documentsDue === 1 ? '' : 's'} expiring</Badge> : null}
                    {r.flags.map((f) => (
                      <Badge key={f} tone="caution">
                        {FLAG_LABEL[f]}
                      </Badge>
                    ))}
                  </span>
                </td>
                <td className="pr-3 text-label-3">
                  <ChevronRight className="size-4" aria-hidden />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 ? <p className="px-4 py-8 text-center text-subhead text-label-2">No resellers match.</p> : null}
      </div>
    </div>
  );
}

type SortKey = 'annuityShare' | 'revenue' | 'gp' | 'margin' | 'mrrBook' | 'winRate' | 'coverage';
const SORTS: { key: SortKey; label: string; get: (r: PerfRow) => number | null }[] = [
  { key: 'annuityShare', label: 'Annuity share', get: (r) => r.annuityShare },
  { key: 'revenue', label: 'Revenue', get: (r) => r.revenue.total },
  { key: 'gp', label: 'Gross profit', get: (r) => r.gp.total },
  { key: 'margin', label: 'GP margin', get: (r) => r.margin.total },
  { key: 'mrrBook', label: 'MRR in force', get: (r) => r.mrrBook },
  { key: 'winRate', label: 'Win rate', get: (r) => r.winRate },
  { key: 'coverage', label: 'Coverage share', get: (r) => r.coverage.share },
];

function League({ rows }: { rows: PerfRow[] }) {
  const [sort, setSort] = useState<SortKey>('annuityShare');
  const get = SORTS.find((s) => s.key === sort)!.get;
  const sorted = [...rows].sort((a, b) => (get(b) ?? -1) - (get(a) ?? -1));
  const three = (s: { hardware: number | null; annuity: number | null; total: number | null }, f: (n: number | null) => string, strong = false) => (
    <>
      <td className="num px-2 py-2.5 text-right">{f(s.hardware)}</td>
      <td className="num px-2 py-2.5 text-right">{f(s.annuity)}</td>
      <td className={cn('num border-r border-separator px-2 py-2.5 text-right', strong && 'font-semibold')}>{f(s.total)}</td>
    </>
  );
  const money = (n: number | null) => (n === null ? '—' : formatRandCompact(n));
  return (
    <div className="space-y-4">
      <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <h2 className="text-headline font-semibold">Revenue by channel</h2>
        <p className="mb-3 text-footnote text-label-2">The blue share is recurring income — the headline measure of how well a channel supports the annuity strategy.</p>
        {rows.some((r) => r.revenue.total) ? <RevenueSplitChart title="Revenue by channel, hardware and annuity" data={sorted.map((r) => ({ label: r.label, hardware: r.revenue.hardware, annuity: r.revenue.annuity }))} /> : <p className="py-6 text-center text-subhead text-label-2">No deals signed in this period.</p>}
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="league-sort" className="text-footnote font-medium text-label-2">
          Rank by
        </label>
        <select id="league-sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={selCls}>
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[1120px] text-footnote">
          <caption className="sr-only">League table, ranked by {SORTS.find((s) => s.key === sort)!.label.toLowerCase()}</caption>
          <thead className="text-caption text-label-2">
            <tr className="border-b border-separator">
              <th scope="col" rowSpan={2} className="w-56 px-4 py-2 text-left align-bottom font-medium">Channel</th>
              <th scope="colgroup" colSpan={3} className="border-r border-separator px-2 pt-2 text-center font-medium">Revenue</th>
              <th scope="colgroup" colSpan={3} className="border-r border-separator px-2 pt-2 text-center font-medium">Gross profit</th>
              <th scope="colgroup" colSpan={3} className="border-r border-separator px-2 pt-2 text-center font-medium">GP margin</th>
              <th scope="col" rowSpan={2} className="px-2 py-2 text-right align-bottom font-medium">Annuity share</th>
              <th scope="col" rowSpan={2} className="px-2 py-2 text-right align-bottom font-medium">MRR in force</th>
              <th scope="col" rowSpan={2} className="px-2 py-2 text-right align-bottom font-medium">Win rate</th>
              <th scope="col" rowSpan={2} className="px-2 py-2 text-right align-bottom font-medium">Coverage share</th>
            </tr>
            <tr className="border-b border-separator">
              {['Revenue', 'Gross profit', 'GP margin'].flatMap((g) => [
                <th key={`${g}h`} scope="col" className="px-2 pb-2 text-right font-normal">Hardware</th>,
                <th key={`${g}a`} scope="col" className="px-2 pb-2 text-right font-normal">Annuity</th>,
                <th key={`${g}t`} scope="col" className="border-r border-separator px-2 pb-2 text-right font-normal">Total</th>,
              ])}
            </tr>
          </thead>
          <tbody className="divide-y divide-separator text-subhead">
            {sorted.map((r, i) => (
              <tr key={r.key} className={r.key === 'direct' ? 'bg-surface-2/60' : ''}>
                <th scope="row" className="px-4 py-2.5 text-left font-medium">
                  <span className="num mr-2 text-label-3">{i + 1}</span>
                  {r.key === 'direct' ? r.label : <Link href={`/resellers/${r.key}`} className="hover:text-accent">{r.label}</Link>}
                  <span className="block pl-5 text-caption font-normal text-label-2">{r.bookings} signed{r.avgDealSize !== null ? ` · avg ${formatRandCompact(r.avgDealSize)}` : ''}</span>
                  {r.flags.length ? (
                    <span className="mt-1 flex flex-wrap gap-1 pl-5">
                      {r.flags.map((f) => (
                        <span key={f} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-caution-soft px-2 py-0.5 text-caption font-semibold text-caution">
                          <AlertTriangle className="size-3" aria-hidden /> {FLAG_LABEL[f]}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </th>
                {three(r.revenue, money, true)}
                {three(r.gp, money)}
                {three(r.margin, pct)}
                <td className="num px-2 py-2.5 text-right font-semibold">{pct(r.annuityShare)}</td>
                <td className="num px-2 py-2.5 text-right">{formatRand(r.mrrBook)}</td>
                <td className="num px-2 py-2.5 text-right">{r.winRate === null ? '—' : `${pct(r.winRate)}`}<span className="block text-caption text-label-2">{r.closed ? `of ${r.closed}` : ''}</span></td>
                <td className="num px-2 py-2.5 text-right">{pct(r.coverage.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-1 text-footnote text-label-2">Win rate: deals that reached Proposed and were won or lost in the period. Coverage share: each channel’s part of today’s annuity contribution on the Overhead Coverage page.</p>
    </div>
  );
}

function NewReseller({ onDone }: { onDone: (id: string) => void }) {
  const [name, setName] = useState('');
  const [trading, setTrading] = useState('');
  const [region, setRegion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveReseller(null, { registeredName: name, tradingName: trading, registrationNo: null, vatNo: null, bbbeeLevel: null, bbbeeExpiry: null, physicalAddress: null, postalAddress: null, region, status: 'PROSPECT', creditTermsDays: null, creditLimit: null, territory: null, exclusivity: false, volumeTargetUnits: null, annuityTargetMrr: null, agreementStart: null, agreementEnd: null, renewalDate: null, accountManagerId: null });
          if (!r.ok) return setError(r.error);
          onDone(r.data.id);
        });
      }}
    >
      <TextField label="Registered name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. SecureLine Distribution (Pty) Ltd" autoComplete="off" />
      <TextField label="Trading name (optional)" value={trading} onChange={(e) => setTrading(e.target.value)} autoComplete="off" />
      <TextField label="Region (optional)" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="e.g. Gauteng" autoComplete="off" />
      <FormError>{error}</FormError>
      <Button type="submit" size="lg" loading={pending}>
        Add reseller
      </Button>
    </form>
  );
}
