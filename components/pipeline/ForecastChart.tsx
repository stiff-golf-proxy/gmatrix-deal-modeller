'use client';

import { useReducedMotion } from 'framer-motion';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { niceTicks } from '@/lib/chart-scale';
import { formatRand, formatRandCompact } from '@/lib/format';

/** Unweighted vs weighted new MRR by close month — same unit, one axis, legend + tooltip. */
export function ForecastChart({ data }: { data: { label: string; mrr: number; mrrW: number }[] }) {
  const reduce = useReducedMotion();
  const ticks = niceTicks(0, Math.max(...data.map((d) => d.mrr), 1), 4);
  return (
    <figure aria-label="New MRR by expected close month, unweighted and weighted">
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-footnote text-label-2" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-[var(--series-annuity)] opacity-30" /> Unweighted
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-[var(--series-annuity)]" /> Weighted
        </li>
      </ul>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: 0 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={16} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} />
          <YAxis domain={[0, ticks.at(-1)!]} ticks={ticks} tickFormatter={formatRandCompact} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={false} width={60} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={({ active, payload }) => {
              const p = active && payload?.[0] ? (payload[0].payload as { label: string; mrr: number; mrrW: number }) : null;
              return p ? (
                <div className="rounded-[var(--radius-control)] bg-surface px-3 py-2 text-footnote shadow-sheet">
                  <div className="mb-1 font-semibold">{p.label}</div>
                  <div className="num">Unweighted {formatRand(p.mrr)}</div>
                  <div className="num">Weighted {formatRand(p.mrrW)}</div>
                </div>
              ) : null;
            }}
          />
          <Bar dataKey="mrr" fill="var(--series-annuity)" fillOpacity={0.3} radius={[4, 4, 0, 0]} isAnimationActive={!reduce} />
          <Bar dataKey="mrrW" fill="var(--series-annuity)" radius={[4, 4, 0, 0]} isAnimationActive={!reduce} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
