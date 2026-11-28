'use client';

import { useReducedMotion } from 'framer-motion';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { niceTicks } from '@/lib/chart-scale';
import { formatPercent, formatRand, formatRandCompact } from '@/lib/format';

interface Row {
  label: string;
  hardware: number;
  annuity: number;
}

/** Revenue by channel, hardware vs annuity (brief §9.4). Same colours as everywhere: hardware orange, annuity blue. */
export function RevenueSplitChart({ data, title }: { data: Row[]; title: string }) {
  const reduce = useReducedMotion();
  const ticks = niceTicks(0, Math.max(...data.map((d) => d.hardware + d.annuity), 1), 4);
  return (
    <figure aria-label={title}>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-footnote text-label-2" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-[var(--series-hardware)]" /> Hardware
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-[var(--series-annuity)]" /> Annuity
        </li>
      </ul>
      <ResponsiveContainer width="100%" height={Math.max(120, data.length * 40 + 36)}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 0 }} barCategoryGap="30%">
          <CartesianGrid stroke="var(--separator)" horizontal={false} />
          <XAxis type="number" domain={[0, ticks.at(-1)!]} ticks={ticks} tickFormatter={formatRandCompact} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="label" width={130} tick={{ fill: 'var(--label)', fontSize: 13 }} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={({ active, payload }) => {
              const p = active && payload?.[0] ? (payload[0].payload as Row) : null;
              if (!p) return null;
              const t = p.hardware + p.annuity;
              return (
                <div className="rounded-[var(--radius-control)] bg-surface px-3 py-2 text-footnote shadow-sheet">
                  <div className="mb-1 font-semibold">{p.label}</div>
                  <div className="num">Hardware {formatRand(p.hardware)}</div>
                  <div className="num">Annuity {formatRand(p.annuity)}</div>
                  <div className="num text-label-2">Annuity share {formatPercent(t ? p.annuity / t : null, 0)}</div>
                </div>
              );
            }}
          />
          <Bar dataKey="hardware" stackId="r" fill="var(--series-hardware)" stroke="var(--surface)" strokeWidth={2} isAnimationActive={!reduce} />
          <Bar dataKey="annuity" stackId="r" fill="var(--series-annuity)" stroke="var(--surface)" strokeWidth={2} radius={[0, 4, 4, 0]} isAnimationActive={!reduce} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
