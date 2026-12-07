'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { formatMonths, formatPercent, formatRand } from '@/lib/format';
import type { ProgrammeSummary } from '@/lib/programme';
import { CashChart, PortfolioBubbles } from './charts';

const COLOURS = ['var(--series-hardware)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-annuity)', 'var(--series-other)'];

export interface PortfolioRow {
  id: string;
  reference: string;
  customer: string;
  title: string;
  stageLabel: string;
  archetype: string;
  headline: string;
  summary: ProgrammeSummary;
  cumulative: number[];
}

type Value = 'npv' | 'cashProfit' | 'riskNpv';
const VALUE_LABEL: Record<Value, string> = { npv: 'NPV', cashProfit: 'Cash profit', riskNpv: 'Risk-weighted NPV' };

export function PortfolioView({ rows }: { rows: PortfolioRow[] }) {
  const [value, setValue] = useState<Value>('npv');
  const colour = (i: number) => COLOURS[i % COLOURS.length]!;
  const points = rows.map((r, i) => ({ id: r.id, label: r.customer, peakFunding: r.summary.peakFunding, value: r.summary[value], revenue: r.summary.revenue, colour: colour(i) }));
  const horizon = Math.min(120, Math.max(12, ...rows.map((r) => r.cumulative.length)));
  const lines = rows.map((r, i) => ({ id: r.id, name: r.customer, colour: colour(i), values: r.cumulative.slice(0, horizon) }));
  const totals = rows.reduce((t, r) => ({ revenue: t.revenue + r.summary.revenue, cash: t.cash + r.summary.cashProfit, peak: t.peak + r.summary.peakFunding, risk: t.risk + r.summary.riskNpv }), { revenue: 0, cash: 0, peak: 0, risk: 0 });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Lifetime revenue', formatRand(totals.revenue)],
          ['Cash profit', formatRand(totals.cash)],
          ['Peak funding (sum)', formatRand(totals.peak)],
          ['Risk-weighted NPV', formatRand(totals.risk)],
        ].map(([l, v]) => (
          <Card key={l} className="p-4">
            <div className="text-footnote text-label-2">{l}</div>
            <div className="num mt-1 text-title-3 font-semibold">{v}</div>
          </Card>
        ))}
      </div>

      <Card>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-headline font-semibold">What each opportunity needs and returns</h2>
            <p className="mt-0.5 text-footnote text-label-2">Further right needs more funding; higher is worth more. Bubble size is lifetime revenue. Top-left is best.</p>
          </div>
          <SegmentedControl<Value> label="Value measure" value={value} onChange={setValue} segments={(Object.keys(VALUE_LABEL) as Value[]).map((k) => ({ value: k, label: VALUE_LABEL[k] }))} />
        </div>
        <PortfolioBubbles points={points} valueLabel={VALUE_LABEL[value]} />
      </Card>

      <Card>
        <h2 className="text-headline font-semibold">Cumulative cash, base case</h2>
        <p className="mb-3 mt-0.5 text-footnote text-label-2">Month 1 is each opportunity’s own start. The dip is the funding it needs; where it crosses zero is payback.</p>
        <CashChart lines={lines} />
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[56rem] text-subhead">
          <thead className="text-left text-footnote text-label-2">
            <tr className="border-b border-separator">
              <th className="px-4 py-3 font-medium">Opportunity</th>
              <th className="px-3 py-3 font-medium">Stage</th>
              <th className="px-3 py-3 text-right font-medium">Revenue</th>
              <th className="px-3 py-3 text-right font-medium">GM</th>
              <th className="px-3 py-3 text-right font-medium">Cash profit</th>
              <th className="px-3 py-3 text-right font-medium">Peak funding</th>
              <th className="px-3 py-3 text-right font-medium">Payback</th>
              <th className="px-3 py-3 text-right font-medium">NPV</th>
              <th className="px-3 py-3 text-right font-medium">Chance</th>
              <th className="px-4 py-3 text-right font-medium">Cost confirmed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-b border-separator last:border-0">
                <td className="px-4 py-3">
                  <Link href={`/deals/${r.id}/programme`} className="flex items-start gap-2.5 hover:text-accent">
                    <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: colour(i) }} aria-hidden />
                    <span>
                      <span className="block font-medium">{r.customer}</span>
                      <span className="block text-footnote text-label-2">
                        {r.title} · {r.reference}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-3">
                  <Badge>{r.stageLabel}</Badge>
                </td>
                <td className="num px-3 py-3 text-right">{formatRand(r.summary.revenue)}</td>
                <td className="num px-3 py-3 text-right">{formatPercent(r.summary.gm)}</td>
                <td className="num px-3 py-3 text-right">{formatRand(r.summary.cashProfit)}</td>
                <td className="num px-3 py-3 text-right">{formatRand(r.summary.peakFunding)}</td>
                <td className="num px-3 py-3 text-right">{r.summary.breakevenMonth ? `Month ${r.summary.breakevenMonth}` : '—'}</td>
                <td className="num px-3 py-3 text-right">{formatRand(r.summary.npv)}</td>
                <td className="num px-3 py-3 text-right">{formatPercent(r.summary.probability, 0)}</td>
                <td className="num px-4 py-3 text-right">{formatPercent(r.summary.costConfirmed, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="px-1 text-footnote text-label-2">Horizons differ by deal (shown on each model); figures are each deal’s base case over its own horizon. {formatMonths(horizon)} shown on the chart.</p>
    </div>
  );
}
