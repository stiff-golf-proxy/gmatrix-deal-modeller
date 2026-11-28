'use client';

import { useReducedMotion } from 'framer-motion';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatPercent, formatRand } from '@/lib/format';

export interface TrendPoint {
  month: string;
  label: string;
  contracted: number | null; // ratio
  projected: number | null; // ratio, from today forward
  contractedR: number;
  overheads: number;
  pipelineR: number;
}

/**
 * Coverage over time (brief §6.1): history plus 36 months forward. One axis (percent of overheads),
 * contracted solid, weighted-pipeline projection dashed, a 100% reference and a "today" marker.
 */
export function CoverageTrend({ points, today, target }: { points: TrendPoint[]; today: string; target: string | null }) {
  const reduce = useReducedMotion();
  const max = Math.max(1.1, ...points.map((p) => Math.max(p.contracted ?? 0, p.projected ?? 0))) ;
  const top = Math.ceil(max * 4) / 4;
  const ticks = Array.from({ length: Math.round(top / 0.25) + 1 }, (_, i) => i * 0.25);
  const todayLabel = points.find((p) => p.month === today)?.label;
  const targetLabel = target ? points.find((p) => p.month === target)?.label : undefined;
  return (
    <figure className="w-full" aria-label="Coverage ratio by month: contracted, and projected with the weighted pipeline">
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-footnote text-label-2" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-[var(--series-annuity)]" /> Contracted
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-0 w-4 border-t-2 border-dashed border-[var(--series-3)]" /> With weighted pipeline
        </li>
      </ul>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={points} margin={{ top: 16, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={28} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} />
          <YAxis domain={[0, top]} ticks={ticks} tickFormatter={(v: number) => formatPercent(v, 0)} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={false} width={48} />
          <ReferenceLine y={1} stroke="var(--positive)" strokeDasharray="4 4" label={{ value: '100% — overheads covered', position: 'insideTopLeft', fill: 'var(--label-2)', fontSize: 11 }} />
          {todayLabel ? <ReferenceLine x={todayLabel} stroke="var(--separator-strong)" label={{ value: 'Today', position: 'insideTopRight', fill: 'var(--label-2)', fontSize: 11 }} /> : null}
          {targetLabel ? <ReferenceLine x={targetLabel} stroke="var(--caution)" strokeDasharray="2 3" label={{ value: 'Target', position: 'insideBottomRight', fill: 'var(--label-2)', fontSize: 11 }} /> : null}
          <Tooltip
            cursor={{ stroke: 'var(--separator-strong)' }}
            content={({ active, payload }) => {
              const p = active && payload?.[0] ? (payload[0].payload as TrendPoint) : null;
              if (!p) return null;
              return (
                <div className="rounded-[var(--radius-control)] bg-surface px-3 py-2 text-footnote shadow-sheet">
                  <div className="mb-1 font-semibold">{p.label}</div>
                  <div className="flex justify-between gap-4">
                    <span>Contracted</span>
                    <span className="num">
                      {formatPercent(p.contracted)} · {formatRand(p.contractedR)}
                    </span>
                  </div>
                  {p.projected !== null ? (
                    <div className="flex justify-between gap-4">
                      <span>With pipeline</span>
                      <span className="num">
                        {formatPercent(p.projected)} · +{formatRand(p.pipelineR)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-4 text-label-2">
                    <span>Overheads</span>
                    <span className="num">{formatRand(p.overheads)}</span>
                  </div>
                </div>
              );
            }}
          />
          <Line dataKey="contracted" stroke="var(--series-annuity)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }} isAnimationActive={!reduce} connectNulls />
          <Line dataKey="projected" stroke="var(--series-3)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }} isAnimationActive={!reduce} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}
