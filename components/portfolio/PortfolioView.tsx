import { Briefcase } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatPercent, formatRand } from '@/lib/format';
import type { ChannelRow, PortfolioData, Split } from '@/lib/insights/portfolio';
import { MrrChart } from './MrrChart';

const label = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-ZA', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const margin = (gp: Split, rev: Split) => ({ hardware: rev.hardware ? gp.hardware / rev.hardware : null, annuity: rev.annuity ? gp.annuity / rev.annuity : null, total: rev.total ? gp.total / rev.total : null });

export function PortfolioView({ data: d }: { data: PortfolioData }) {
  if (d.dealCount === 0) {
    return (
      <div className="rounded-[var(--radius-card)] bg-surface shadow-card">
        <EmptyState icon={Briefcase} title="No approved or signed deals yet" message="The portfolio fills in as deals are approved and signed." />
      </div>
    );
  }
  const annuityShare = d.total.revenue.total ? d.total.revenue.annuity / d.total.revenue.total : null;
  const mixTotal = d.mix.SALE + d.mix.RENTAL + d.mix.CUSTOM;
  const maxStage = Math.max(...d.byStage.map((s) => s.value), 1);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Contracted MRR" value={formatRand(d.signedMrr)} detail={d.approvedMrr ? `+${formatRand(d.approvedMrr)} approved, not yet signed` : 'Signed deals'} />
        <Tile label="Annuity share of revenue" value={formatPercent(annuityShare, 0)} detail="The shift-to-annuity indicator" />
        <Tile label="Cash committed to hardware" value={formatRand(d.cashCommitted)} detail="G Matrix’s own cash, incl. funder deposits" />
        <Tile label="Owed to funders" value={formatRand(d.funderExposure)} detail="Outstanding principal across funded deals" />
      </div>

      <section className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
        <div className="p-5 pb-2">
          <h2 className="text-headline font-semibold">Revenue, gross profit and margin</h2>
          <p className="text-footnote text-label-2">Over the full term of each approved, sent or signed deal, excl. VAT, by channel.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-subhead">
            <caption className="sr-only">Revenue, gross profit and margin by channel, split into hardware and annuity</caption>
            <thead>
              <tr className="border-b border-separator text-footnote text-label-2">
                <th scope="col" className="px-5 py-2 text-left font-medium">Channel</th>
                {['Revenue', 'Gross profit', 'Margin'].map((h) => (
                  <th key={h} scope="colgroup" colSpan={3} className="px-2 py-2 text-center font-medium">
                    {h}
                  </th>
                ))}
                <th scope="col" className="px-5 py-2 text-right font-medium">MRR</th>
              </tr>
              <tr className="border-b border-separator text-caption text-label-2">
                <th />
                {[0, 1, 2].map((g) => (
                  <Fragment3 key={g} />
                ))}
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-separator">
              {[...d.rows, d.total].map((r) => (
                <ChannelLine key={r.key} r={r} bold={r.key === 'all'} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
          <h2 className="text-headline font-semibold">Contracted MRR over time</h2>
          <p className="mb-2 text-footnote text-label-2">Monthly recurring fees from signed deals, with escalation and roll-offs.</p>
          <MrrChart data={d.mrrSeries.map((p) => ({ ...p, label: label(p.month) }))} today={d.today} />
        </section>
        <section className="space-y-5 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
          <div>
            <h2 className="text-headline font-semibold">Sale vs rental</h2>
            <p className="mb-3 text-footnote text-label-2">Share of contract value</p>
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`Rental ${formatPercent(mixTotal ? d.mix.RENTAL / mixTotal : 0, 0)}, sale ${formatPercent(mixTotal ? d.mix.SALE / mixTotal : 0, 0)}, custom ${formatPercent(mixTotal ? d.mix.CUSTOM / mixTotal : 0, 0)}`}>
              {(
                [
                  ['RENTAL', 'var(--series-annuity)'],
                  ['SALE', 'var(--series-hardware)'],
                  ['CUSTOM', 'var(--series-3)'],
                ] as const
              ).map(([k, c]) => (d.mix[k] > 0 ? <span key={k} style={{ width: `${(d.mix[k] / mixTotal) * 100}%`, background: c }} /> : null))}
            </div>
            <ul className="mt-2 space-y-1 text-footnote">
              {(
                [
                  ['RENTAL', 'Rental', 'var(--series-annuity)'],
                  ['SALE', 'Sale', 'var(--series-hardware)'],
                  ['CUSTOM', 'Custom', 'var(--series-3)'],
                ] as const
              ).map(([k, l, c]) => (
                <li key={k} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: c }} aria-hidden /> {l} · {d.mixCount[k]} deal{d.mixCount[k] === 1 ? '' : 's'}
                  </span>
                  <span className="num">{formatPercent(mixTotal ? d.mix[k] / mixTotal : 0, 0)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-headline font-semibold">Pipeline by stage</h2>
            <ul className="mt-2 space-y-1.5 text-footnote">
              {d.byStage.map((s) => (
                <li key={s.stage} className="grid grid-cols-[110px_1fr_auto] items-center gap-2">
                  <span className="text-label-2">{s.label}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                    <span className="block h-full rounded-full bg-[var(--series-annuity)]" style={{ width: `${(s.value / maxStage) * 100}%` }} />
                  </span>
                  <span className="num">
                    {s.count} · {formatRand(s.value)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}

function Fragment3() {
  return (
    <>
      <th scope="col" className="px-2 py-1 text-right font-normal">Hardware</th>
      <th scope="col" className="px-2 py-1 text-right font-normal">Annuity</th>
      <th scope="col" className="px-2 py-1 text-right font-normal">Total</th>
    </>
  );
}

function ChannelLine({ r, bold }: { r: ChannelRow; bold?: boolean }) {
  const m = margin(r.gp, r.revenue);
  const cell = 'num px-2 py-2.5 text-right';
  return (
    <tr className={bold ? 'font-semibold' : ''}>
      <th scope="row" className="px-5 py-2.5 text-left font-[inherit]">
        {r.label}
        <span className="block text-caption font-normal text-label-2">
          {r.deals} deal{r.deals === 1 ? '' : 's'}
        </span>
      </th>
      <td className={cell}>{formatRand(r.revenue.hardware)}</td>
      <td className={cell}>{formatRand(r.revenue.annuity)}</td>
      <td className={cell}>{formatRand(r.revenue.total)}</td>
      <td className={cell}>{formatRand(r.gp.hardware)}</td>
      <td className={cell}>{formatRand(r.gp.annuity)}</td>
      <td className={cell}>{formatRand(r.gp.total)}</td>
      <td className={cell}>{formatPercent(m.hardware)}</td>
      <td className={cell}>{formatPercent(m.annuity)}</td>
      <td className={cell}>{formatPercent(m.total)}</td>
      <td className="num px-5 py-2.5 text-right">{formatRand(r.mrr)}</td>
    </tr>
  );
}

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
      <span className="text-footnote font-medium text-label-2">{label}</span>
      <span className="num text-title-2 font-semibold tracking-tight">{value}</span>
      <span className="text-footnote text-label-2">{detail}</span>
    </div>
  );
}
