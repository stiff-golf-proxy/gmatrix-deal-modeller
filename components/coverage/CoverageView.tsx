import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Wallet } from 'lucide-react';
import { addMonths, type CoverageResult } from '@/lib/coverage/engine';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';
import { CoverageTrend } from './CoverageTrend';
import { Gauge } from './Gauge';

const label = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-ZA', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export function CoverageView({ c, today, opening, target, canEdit, byChannel = [] }: { c: CoverageResult; today: string; opening: { monthly: number; status: 'ESTIMATE' | 'CONFIRMED'; basis: string | null } | null; target: string | null; canEdit: boolean; byChannel?: { key: string; label: string; amount: number }[] }) {
  const cur = c.current;
  if (cur.overheads <= 0) {
    return (
      <div className="rounded-[var(--radius-card)] bg-surface shadow-card">
        <EmptyState icon={Wallet} title="Add your monthly overheads" message="Coverage shows how much of your overheads recurring income pays for. Start by entering them." action={canEdit ? <Link href="/settings/overheads" className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-accent px-4 font-semibold text-accent-text">Enter overheads</Link> : undefined} />
      </div>
    );
  }
  const projectedAdd = cur.weightedPipeline;
  // Pipeline projection is time-based; show the best projected ratio in the next 12 months for the tile.
  const next12 = c.points.filter((p) => p.month > today && p.month <= addMonths(today, 12));
  const peakProjected = next12.reduce((m, p) => Math.max(m, p.projectedRatio ?? 0), cur.projectedRatio ?? 0);
  const onTrack = c.onTrack;
  const points = c.points.map((p) => ({ month: p.month, label: label(p.month), contracted: p.ratio, projected: p.month >= today ? p.projectedRatio : null, contractedR: p.contracted, overheads: p.overheads, pipelineR: p.weightedPipeline }));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <section aria-label="Coverage" className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] bg-surface p-6 text-center shadow-card">
          <Gauge ratio={cur.ratio} projected={peakProjected} />
          <div className="num -mt-16 text-[56px] font-semibold leading-none tracking-tight">{formatPercent(cur.ratio, 0)}</div>
          <p className="text-subhead text-label-2">of {formatRand(cur.overheads)} monthly overheads covered by contracted recurring income</p>
          {onTrack ? (
            onTrack.reaches ? (
              <Badge tone="positive">On track for {label(onTrack.target)}</Badge>
            ) : (
              <Badge tone="negative">Behind target · {label(onTrack.target)}</Badge>
            )
          ) : canEdit ? (
            <Link href="/settings/overheads" className="text-footnote text-accent">
              Set a target date
            </Link>
          ) : null}
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <Tile label="Monthly gap to 100%" value={formatRand(c.gap)} detail={`Contracted ${formatRand(cur.contracted)} a month`} />
          <Tile label="Rental units to close it" value={c.unitsNeeded === null ? '—' : formatNumber(c.unitsNeeded)} detail={c.avgContributionPerRentalUnit ? `At ${formatRand(c.avgContributionPerRentalUnit)} average contribution per unit` : 'Appears once a rental deal is signed'} />
          <Tile label="With the weighted pipeline" value={formatPercent(peakProjected, 0)} detail={projectedAdd > 0 ? `+${formatRand(projectedAdd)} a month today` : 'Best month in the next 12, if open deals close as weighted'} />
          <Tile
            label="Opening annuity book"
            value={formatRand(opening?.monthly ?? 0)}
            detail={
              <span className="flex flex-wrap items-center gap-1.5">
                {opening?.status === 'CONFIRMED' ? <Badge tone="positive">Confirmed</Badge> : <Badge tone="caution">Estimate</Badge>}
                {opening?.basis ?? (canEdit ? <Link href="/settings/overheads" className="text-accent">Enter it</Link> : 'Not entered')}
              </span>
            }
          />
        </div>
      </div>

      <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <h2 className="text-headline font-semibold">Coverage over time</h2>
        <p className="mb-3 text-footnote text-label-2">History and the next 36 months from signed contracts. Signed deals count from their start date and drop off when they end.</p>
        <CoverageTrend points={points} today={today} target={target} />
        {c.rollOffs.length ? (
          <p className="mt-3 text-footnote text-label-2">
            Contracts end: {c.rollOffs.slice(0, 4).map((r) => `${label(r.month)} (−${formatRand(r.amount)} a month)`).join(' · ')}. Plan renewals ahead of these.
          </p>
        ) : null}
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer py-2 text-subhead text-accent">Show the numbers</summary>
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[480px] text-footnote">
              <caption className="sr-only">Coverage by month</caption>
              <thead className="text-label-2">
                <tr>
                  <th scope="col" className="py-1.5 text-left font-medium">Month</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Overheads</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Contracted</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Coverage</th>
                  <th scope="col" className="py-1.5 text-right font-medium">With pipeline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-separator">
                {c.points.map((p) => (
                  <tr key={p.month} className={p.month === today ? 'font-semibold' : ''}>
                    <th scope="row" className="py-1.5 text-left font-normal">{label(p.month)}</th>
                    <td className="num py-1.5 text-right">{formatRand(p.overheads)}</td>
                    <td className="num py-1.5 text-right">{formatRand(p.contracted)}</td>
                    <td className="num py-1.5 text-right">{formatPercent(p.ratio, 0)}</td>
                    <td className="num py-1.5 text-right">{p.month >= today ? formatPercent(p.projectedRatio, 0) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <BookSources byChannel={byChannel} opening={opening?.monthly ?? 0} />
    </div>
  );
}

/** Where today's annuity contribution comes from: Direct, each reseller and the opening book (brief §9.4). */
function BookSources({ byChannel, opening }: { byChannel: { key: string; label: string; amount: number }[]; opening: number }) {
  const rows = [...byChannel.filter((b) => b.amount > 0).sort((a, b) => (a.key === 'direct' ? -1 : b.key === 'direct' ? 1 : b.amount - a.amount)), ...(opening > 0 ? [{ key: 'opening', label: 'Opening book (before this system)', amount: opening }] : [])];
  const total = rows.reduce((s, r) => s + r.amount, 0);
  if (!total) return null;
  return (
    <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
      <h2 className="text-headline font-semibold">Where the annuity book comes from</h2>
      <p className="mb-4 text-footnote text-label-2">Each channel’s monthly contribution towards overheads today.</p>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 sm:grid-cols-[minmax(0,14rem)_1fr_auto]">
            <span className="truncate text-subhead">{r.key === 'direct' || r.key === 'opening' ? r.label : <Link href={`/resellers/${r.key}`} className="hover:text-accent">{r.label}</Link>}</span>
            <span className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <span className={r.key === 'opening' ? 'block h-full rounded-full bg-[var(--series-other)]' : 'block h-full rounded-full bg-[var(--series-annuity)]'} style={{ width: `${(r.amount / total) * 100}%` }} />
            </span>
            <span className="num text-right text-subhead">
              {formatRand(r.amount)} <span className="text-label-2">· {formatPercent(r.amount / total, 0)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tile({ label, value, detail }: { label: string; value: string; detail: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
      <span className="text-footnote font-medium text-label-2">{label}</span>
      <span className="num text-title-1 font-semibold tracking-tight">{value}</span>
      <span className="text-footnote text-label-2">{detail}</span>
    </div>
  );
}
