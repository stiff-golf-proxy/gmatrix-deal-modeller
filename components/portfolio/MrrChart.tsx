'use client';

import { useReducedMotion } from 'framer-motion';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { niceTicks } from '@/lib/chart-scale';
import { formatRand, formatRandCompact } from '@/lib/format';

/** Contracted MRR over time — one series, so the title names it and no legend is needed. */
export function MrrChart({ data, today }: { data: { label: string; month: string; mrr: number }[]; today: string }) {
  const reduce = useReducedMotion();
  const ticks = niceTicks(0, Math.max(...data.map((d) => d.mrr), 1), 4);
  const todayLabel = data.find((d) => d.month === today)?.label;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid stroke="var(--separator)" vertical={false} />
        <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={28} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} />
        <YAxis domain={[0, ticks.at(-1)!]} ticks={ticks} tickFormatter={formatRandCompact} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={false} width={64} />
        {todayLabel ? <ReferenceLine x={todayLabel} stroke="var(--separator-strong)" label={{ value: 'Today', position: 'insideTopRight', fill: 'var(--label-2)', fontSize: 11 }} /> : null}
        <Tooltip
          cursor={{ stroke: 'var(--separator-strong)' }}
          content={({ active, payload }) => {
            const p = active && payload?.[0] ? (payload[0].payload as { label: string; mrr: number }) : null;
            return p ? (
              <div className="rounded-[var(--radius-control)] bg-surface px-3 py-2 text-footnote shadow-sheet">
                <div className="font-semibold">{p.label}</div>
                <div className="num">{formatRand(p.mrr)} a month</div>
              </div>
            ) : null;
          }}
        />
        <Area dataKey="mrr" type="stepAfter" stroke="var(--series-annuity)" strokeWidth={2} fill="var(--series-annuity)" fillOpacity={0.12} isAnimationActive={!reduce} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
