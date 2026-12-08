'use client';

import { useReducedMotion } from 'framer-motion';
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { niceTicks, spreadLabels } from '@/lib/chart-scale';
import { formatRand, formatRandCompact } from '@/lib/format';

export interface CashSeries {
  id: string;
  name: string;
  colour: string;
  cumulative: number[];
  emphasis?: boolean;
  /** Marks the month cumulative cash turns positive for good (null/undefined = no marker). */
  paybackMonth?: number | null;
}

/**
 * Combined cumulative cash flow (brief §6). Minimal axes, a zero line, direct labels at each line's
 * end instead of a legend, and a tooltip with exact rand values. Colours come from theme tokens.
 */
export function CumulativeChart({ series, height = 300 }: { series: CashSeries[]; height?: number }) {
  const reduce = useReducedMotion();
  const horizon = Math.max(0, ...series.map((s) => s.cumulative.length - 1));
  const data = Array.from({ length: horizon + 1 }, (_, month) => {
    const row: Record<string, number | undefined> = { month };
    for (const s of series) row[s.id] = s.cumulative[month];
    return row;
  });
  const lowest = Math.min(0, ...series.flatMap((s) => s.cumulative));
  const highest = Math.max(0, ...series.flatMap((s) => s.cumulative));
  const ticks = niceTicks(lowest, highest);
  // End labels: estimate each line's end position in pixels, spread them ≥14 px apart, and pass each
  // label its fixed offset (deterministic, so labels don't move during the line animation).
  const plotH = height - 12 - 4 - 30;
  const span = ticks.at(-1)! - ticks[0]! || 1;
  const rawY = series.map((s) => ((ticks.at(-1)! - (s.cumulative.at(-1) ?? 0)) / span) * plotH);
  const spread = spreadLabels(rawY);
  const offsets = Object.fromEntries(series.map((s, i) => [s.id, spread[i]! - rawY[i]!]));
  const summary = series
    .map((s) => `${s.name}: ends at ${formatRand(s.cumulative.at(-1) ?? 0)}, lowest ${formatRand(Math.min(0, ...s.cumulative))}${s.paybackMonth ? `, pays back in month ${s.paybackMonth}` : ''}`)
    .join('; ');
  const paybacks = series.filter((s) => s.paybackMonth != null && s.paybackMonth > 0 && s.paybackMonth < s.cumulative.length);

  return (
    <figure role="img" aria-label={`Cumulative cash flow by month. ${summary}.`} className="w-full">
      {series.length > 1 ? (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-footnote text-label-2" aria-hidden>
          {series.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full" style={{ background: s.colour }} />
              {s.name}
            </li>
          ))}
        </ul>
      ) : null}
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 12, right: 112, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis
            dataKey="month"
            type="number"
            domain={[0, horizon]}
            ticks={Array.from({ length: Math.floor(horizon / 6) + 1 }, (_, i) => i * 6)}
            tick={{ fill: 'var(--label-2)', fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: 'var(--separator-strong)' }}
            label={{ value: 'Months', position: 'insideBottomRight', offset: -2, fill: 'var(--label-2)', fontSize: 12 }}
          />
          <YAxis domain={[ticks[0]!, ticks.at(-1)!]} ticks={ticks} tickFormatter={formatRandCompact} tick={{ fill: 'var(--label-2)', fontSize: 12 }} tickLine={false} axisLine={false} width={68} />
          <ReferenceLine y={0} stroke="var(--separator-strong)" />
          <Tooltip content={(p) => <ChartTooltip active={p.active} payload={p.payload as unknown as TipEntry[]} label={p.label as number} series={series} />} cursor={{ stroke: 'var(--separator-strong)' }} />
          {series.map((s) => (
            <Line
              key={s.id}
              dataKey={s.id}
              name={s.name}
              type="linear"
              stroke={s.colour}
              strokeWidth={s.emphasis ? 3 : 2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0, fill: s.colour }}
              isAnimationActive={!reduce}
              animationDuration={350}
              connectNulls={false}
              label={endLabel(s, offsets[s.id] ?? 0)}
            />
          ))}
          {paybacks.map((s) => (
            <ReferenceDot
              key={`pb-${s.id}`}
              x={s.paybackMonth!}
              y={s.cumulative[s.paybackMonth!]!}
              r={5}
              fill="var(--surface)"
              stroke={s.colour}
              strokeWidth={2.5}
              ifOverflow="extendDomain"
              label={{ value: `Payback m${s.paybackMonth}`, position: 'top', fill: s.colour, fontSize: 11, fontWeight: 600 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

/** Direct label at the end of each line, in the line's colour (no legend needed). */
function endLabel(s: CashSeries, offset: number) {
  const EndLabel = (raw: unknown) => {
    const p = raw as { x?: number | string; y?: number | string; index?: number };
    const x = Number(p.x);
    const y = Number(p.y);
    if (p.index !== s.cumulative.length - 1 || !Number.isFinite(x) || !Number.isFinite(y)) return <g />;
    const ly = y + 4 + offset;
    return (
      <text x={x + 6} y={ly} fill={s.colour} fontSize={12} fontWeight={s.emphasis ? 600 : 500}>
        {s.name.length > 17 ? `${s.name.slice(0, 16)}…` : s.name}
      </text>
    );
  };
  return EndLabel;
}

interface TipEntry {
  dataKey?: string | number;
  value?: number;
}

function ChartTooltip({ active, payload, label, series }: { active?: boolean; payload?: TipEntry[]; label?: number; series: CashSeries[] }) {
  if (!active || !payload?.length) return null;
  const rows = series.map((s) => ({ s, v: payload.find((p) => p.dataKey === s.id)?.value })).filter((r) => typeof r.v === 'number');
  return (
    <div className="rounded-[var(--radius-control)] bg-surface px-3 py-2 text-footnote shadow-sheet">
      <div className="mb-1 font-semibold">Month {label}</div>
      {rows.map(({ s, v }) => (
        <div key={s.id} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: s.colour }} aria-hidden />
            {s.name}
          </span>
          <span className="num">{formatRand(v as number)}</span>
        </div>
      ))}
    </div>
  );
}
