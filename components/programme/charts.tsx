'use client';

/**
 * Programme charts. All colours are theme tokens (light and dark), every chart has a text summary
 * for screen readers, and series are labelled directly or with a compact key rather than colour alone.
 */

import { useReducedMotion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { niceTicks } from '@/lib/chart-scale';
import { formatNumber, formatPercent, formatRand, formatRandCompact } from '@/lib/format';
import { GROUP_COLOUR, GROUP_LABEL, STATUS_LABEL } from '@/lib/programme/labels';
import type { Lever, StreamResult } from '@/lib/programme';
import type { Status, StreamGroup } from '@/lib/programme/schema';

const axisTick = { fill: 'var(--label-2)', fontSize: 12 };
const GROUPS: StreamGroup[] = ['DEVELOPMENT', 'HARDWARE', 'RENTAL', 'RECURRING', 'FIXED'];

function Tip({ title, rows }: { title: string; rows: { label: string; value: string; colour?: string }[] }) {
  return (
    <div className="max-w-xs rounded-[var(--radius-control)] bg-surface px-3 py-2 text-footnote shadow-sheet">
      <div className="mb-1 font-semibold">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5">
            {r.colour ? <span className="size-2 shrink-0 rounded-full" style={{ background: r.colour }} aria-hidden /> : null}
            {r.label}
          </span>
          <span className="num">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Key({ items }: { items: { label: string; colour: string; dashed?: boolean; dot?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-footnote text-label-2" aria-hidden>
      {items.map((s) => (
        <li key={s.label} className="flex items-center gap-1.5">
          {s.dot ? <span className="size-2.5 rounded-[3px]" style={{ background: s.colour }} /> : <span className="h-0 w-4 border-t-2" style={{ borderColor: s.colour, borderStyle: s.dashed ? 'dashed' : 'solid' }} />}
          {s.label}
        </li>
      ))}
    </ul>
  );
}

// ───────────── Cumulative cash ─────────────

export interface CashLine {
  id: string;
  name: string;
  colour: string;
  values: number[];
  emphasis?: boolean;
  dashed?: boolean;
}

/** Cumulative cash by month with gates and milestones marked, and the funding peak called out. */
export function CashChart({ lines, markers = [], peak, height = 320 }: { lines: CashLine[]; markers?: { month: number; label: string; kind: 'gate' | 'milestone' }[]; peak?: { month: number; value: number; label: string } | null; height?: number }) {
  const reduce = useReducedMotion();
  const horizon = Math.max(0, ...lines.map((l) => l.values.length));
  const data = Array.from({ length: horizon }, (_, i) => {
    const row: Record<string, number | undefined> = { month: i + 1 };
    for (const l of lines) row[l.id] = l.values[i];
    return row;
  });
  const all = lines.flatMap((l) => l.values);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
  const step = horizon > 72 ? 12 : 6;
  const summary = lines.map((l) => `${l.name}: lowest ${formatRand(Math.min(0, ...l.values))}, ends at ${formatRand(l.values.at(-1) ?? 0)}`).join('; ');
  return (
    <figure role="img" aria-label={`Cumulative cash by month. ${summary}.`}>
      <Key items={lines.map((l) => ({ label: l.name, colour: l.colour, dashed: l.dashed }))} />
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 16, right: 16, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis dataKey="month" type="number" domain={[1, horizon]} ticks={Array.from({ length: Math.floor(horizon / step) }, (_, i) => (i + 1) * step)} tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} />
          <YAxis domain={[ticks[0]!, ticks.at(-1)!]} ticks={ticks} tickFormatter={formatRandCompact} tick={axisTick} tickLine={false} axisLine={false} width={68} />
          <ReferenceLine y={0} stroke="var(--separator-strong)" />
          {markers.map((m) => (
            <ReferenceLine key={`${m.kind}-${m.month}-${m.label}`} x={m.month} stroke={m.kind === 'gate' ? 'var(--caution)' : 'var(--separator-strong)'} strokeDasharray={m.kind === 'gate' ? '4 3' : '2 4'} />
          ))}
          {peak && peak.value < 0 ? <ReferenceDot x={peak.month} y={peak.value} r={5} fill="var(--negative)" stroke="var(--surface)" strokeWidth={2} label={{ value: peak.label, position: 'bottom', fill: 'var(--negative)', fontSize: 12, fontWeight: 600 }} /> : null}
          <Tooltip
            cursor={{ stroke: 'var(--separator-strong)' }}
            content={(p) => {
              if (!p.active || !p.payload?.length) return null;
              const month = Number(p.label);
              const here = markers.filter((m) => m.month === month).map((m) => m.label);
              return <Tip title={`Month ${month}${here.length ? ` · ${here.join(', ')}` : ''}`} rows={lines.map((l) => ({ label: l.name, value: formatRand(l.values[month - 1] ?? 0), colour: l.colour }))} />;
            }}
          />
          {lines.map((l) => (
            <Line key={l.id} dataKey={l.id} name={l.name} type="linear" stroke={l.colour} strokeWidth={l.emphasis ? 3 : 2} strokeDasharray={l.dashed ? '6 4' : undefined} dot={false} activeDot={{ r: 4, strokeWidth: 0, fill: l.colour }} isAnimationActive={!reduce} animationDuration={350} />
          ))}
        </LineChart>
      </ResponsiveContainer>
      {markers.length ? (
        <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-label-2">
          {markers.map((m) => (
            <span key={`${m.kind}-${m.month}-${m.label}-c`}>
              <span className={m.kind === 'gate' ? 'font-semibold text-caution' : 'font-semibold'}>M{m.month}</span> {m.label}
            </span>
          ))}
        </figcaption>
      ) : null}
    </figure>
  );
}

// ───────────── Cash in by stream ─────────────

/** Cash received each quarter (or year, on long programmes), stacked by stream group. */
export function InflowMixChart({ inflowByGroup, horizon, height = 260 }: { inflowByGroup: Record<StreamGroup, number[]>; horizon: number; height?: number }) {
  const reduce = useReducedMotion();
  const bucket = horizon > 72 ? 12 : 3;
  const groups = GROUPS.filter((g) => inflowByGroup[g].some((x) => Math.abs(x) > 0.5));
  const data = Array.from({ length: Math.ceil(horizon / bucket) }, (_, b) => {
    const row: Record<string, number | string> = { label: bucket === 12 ? `Y${b + 1}` : `Q${b + 1}` };
    for (const g of groups) row[g] = inflowByGroup[g].slice(b * bucket, (b + 1) * bucket).reduce((s, x) => s + x, 0);
    return row;
  });
  const max = Math.max(1, ...data.map((r) => groups.reduce((s, g) => s + Math.max(0, r[g] as number), 0)));
  const ticks = niceTicks(0, max, 4);
  return (
    <figure role="img" aria-label={`Cash received per ${bucket === 12 ? 'year' : 'quarter'} by stream: ${groups.map((g) => `${GROUP_LABEL[g]} ${formatRand(inflowByGroup[g].reduce((s, x) => s + x, 0))}`).join(', ')}.`}>
      <Key items={groups.map((g) => ({ label: GROUP_LABEL[g], colour: GROUP_COLOUR[g], dot: true }))} />
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} interval="preserveStartEnd" minTickGap={8} />
          <YAxis domain={[0, ticks.at(-1)!]} ticks={ticks} tickFormatter={formatRandCompact} tick={axisTick} tickLine={false} axisLine={false} width={64} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={(p) => (p.active && p.payload?.length ? <Tip title={String(p.label)} rows={groups.map((g) => ({ label: GROUP_LABEL[g], value: formatRand((p.payload![0]!.payload as Record<string, number>)[g] ?? 0), colour: GROUP_COLOUR[g] }))} /> : null)}
          />
          {groups.map((g, i) => (
            <Bar key={g} dataKey={g} stackId="in" fill={GROUP_COLOUR[g]} radius={i === groups.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={!reduce} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

// ───────────── Gross profit by stream ─────────────

/** Revenue and gross profit by stream, coloured by group, with the cost status called out. */
export function StreamProfitChart({ streams }: { streams: StreamResult[] }) {
  const reduce = useReducedMotion();
  const rows = streams
    .filter((s) => s.enabled && (Math.abs(s.revenue) > 0.5 || Math.abs(s.cost) > 0.5))
    .map((s) => ({ key: s.key, label: s.label.length > 38 ? `${s.label.slice(0, 37)}…` : s.label, full: s.label, gp: s.gp, revenue: s.revenue, cost: s.cost, gm: s.gm, group: s.group, costStatus: s.costStatus }))
    .sort((a, b) => b.gp - a.gp);
  const ticks = niceTicks(Math.min(0, ...rows.map((r) => r.gp)), Math.max(0, ...rows.map((r) => r.gp)), 4);
  return (
    <figure role="img" aria-label={`Gross profit by stream: ${rows.map((r) => `${r.full} ${formatRand(r.gp)}`).join('; ')}.`}>
      <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 40 + 40)}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 72, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" horizontal={false} />
          <XAxis type="number" domain={[ticks[0]!, ticks.at(-1)!]} ticks={ticks} tickFormatter={formatRandCompact} tick={axisTick} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="label" width={210} tick={{ fill: 'var(--label)', fontSize: 12 }} tickLine={false} axisLine={false} />
          <ReferenceLine x={0} stroke="var(--separator-strong)" />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={(p) => {
              const r = p.active && p.payload?.[0] ? (p.payload[0].payload as (typeof rows)[number]) : null;
              return r ? (
                <Tip
                  title={r.full}
                  rows={[
                    { label: 'Revenue', value: formatRand(r.revenue) },
                    { label: 'Direct cost', value: formatRand(r.cost) },
                    { label: 'Gross profit', value: `${formatRand(r.gp)} (${formatPercent(r.gm)})` },
                    { label: 'Cost basis', value: STATUS_LABEL[r.costStatus as Status] },
                  ]}
                />
              ) : null;
            }}
          />
          <Bar dataKey="gp" radius={3} isAnimationActive={!reduce}>
            {rows.map((r) => (
              <Cell key={r.key} fill={GROUP_COLOUR[r.group]} fillOpacity={r.costStatus === 'CONFIRMED' ? 1 : 0.55} />
            ))}
            <LabelList dataKey="gp" position="right" formatter={(v: unknown) => formatRandCompact(Number(v))} style={{ fill: 'var(--label-2)', fontSize: 12 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="mt-1 text-caption text-label-2">Paler bars rest on assumed or unconfirmed costs.</figcaption>
    </figure>
  );
}

// ───────────── Deployment ─────────────

export function DeploymentChart({ deployed, installed, unitLabel, height = 220 }: { deployed: number[]; installed: number[]; unitLabel: string; height?: number }) {
  const reduce = useReducedMotion();
  const last = deployed.reduce((a, x, i) => (x > 0.001 ? i : a), 0);
  const end = Math.min(deployed.length, Math.max(12, last + 4));
  const data = Array.from({ length: end }, (_, i) => ({ month: i + 1, deployed: deployed[i] ?? 0, installed: installed[i] ?? 0 }));
  const ticksL = niceTicks(0, Math.max(1, ...data.map((d) => d.deployed)), 4);
  const ticksR = niceTicks(0, Math.max(1, installed[end - 1] ?? 1), 4);
  return (
    <figure role="img" aria-label={`${formatNumber(installed.at(-1) ?? 0)} ${unitLabel} deployed by month ${last + 1}.`}>
      <Key
        items={[
          { label: `Deployed per month`, colour: 'var(--series-hardware)', dot: true },
          { label: `Installed base`, colour: 'var(--accent)' },
        ]}
      />
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} interval="preserveStartEnd" minTickGap={16} />
          <YAxis yAxisId="l" domain={[0, ticksL.at(-1)!]} ticks={ticksL} tickFormatter={(v: number) => formatNumber(v)} tick={axisTick} tickLine={false} axisLine={false} width={56} />
          <YAxis yAxisId="r" orientation="right" domain={[0, ticksR.at(-1)!]} ticks={ticksR} tickFormatter={(v: number) => formatNumber(v)} tick={axisTick} tickLine={false} axisLine={false} width={64} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={(p) => {
              const r = p.active && p.payload?.[0] ? (p.payload[0].payload as (typeof data)[number]) : null;
              return r ? (
                <Tip
                  title={`Month ${r.month}`}
                  rows={[
                    { label: 'Deployed', value: formatNumber(r.deployed), colour: 'var(--series-hardware)' },
                    { label: 'Installed base', value: formatNumber(r.installed), colour: 'var(--accent)' },
                  ]}
                />
              ) : null;
            }}
          />
          <Bar yAxisId="l" dataKey="deployed" fill="var(--series-hardware)" radius={[2, 2, 0, 0]} isAnimationActive={!reduce} />
          <Line yAxisId="r" dataKey="installed" stroke="var(--accent)" strokeWidth={2} dot={false} type="monotone" isAnimationActive={!reduce} />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  );
}

// ───────────── Cases ─────────────

export interface CasePoint {
  key: string;
  label: string;
  peakFunding: number;
  cashProfit: number;
  colour: string;
  base?: boolean;
}

/** Each case as a point: funding it needs (right = more) against what it earns (up = more). */
export function CaseMap({ points, height = 300 }: { points: CasePoint[]; height?: number }) {
  // Floors keep the axes readable when every case is self-funding (peak funding of zero).
  const xt = niceTicks(0, Math.max(100_000, ...points.map((p) => p.peakFunding)), 4);
  const yt = niceTicks(Math.min(0, ...points.map((p) => p.cashProfit)), Math.max(100_000, ...points.map((p) => p.cashProfit)), 4);
  return (
    <figure role="img" aria-label={`Cases by peak funding and cash profit: ${points.map((p) => `${p.label}: peak ${formatRand(p.peakFunding)}, profit ${formatRand(p.cashProfit)}`).join('; ')}.`}>
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 16, right: 24, bottom: 20, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" />
          <XAxis type="number" dataKey="peakFunding" name="Peak funding" domain={[0, xt.at(-1)!]} ticks={xt} tickFormatter={formatRandCompact} tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} label={{ value: 'Peak funding needed →', position: 'insideBottom', offset: -12, fill: 'var(--label-2)', fontSize: 12 }} />
          <YAxis type="number" dataKey="cashProfit" name="Cash profit" domain={[yt[0]!, yt.at(-1)!]} ticks={yt} tickFormatter={formatRandCompact} tick={axisTick} tickLine={false} axisLine={false} width={68} />
          <ReferenceLine y={0} stroke="var(--separator-strong)" />
          <Tooltip
            cursor={false}
            content={(p) => {
              const r = p.active && p.payload?.[0] ? (p.payload[0].payload as CasePoint) : null;
              return r ? (
                <Tip
                  title={r.label}
                  rows={[
                    { label: 'Peak funding', value: formatRand(r.peakFunding) },
                    { label: 'Cash profit', value: formatRand(r.cashProfit) },
                  ]}
                />
              ) : null;
            }}
          />
          <Scatter data={points} isAnimationActive={false}>
            {points.map((p) => (
              <Cell key={p.key} fill={p.colour} stroke={p.base ? 'var(--label)' : 'var(--surface)'} strokeWidth={p.base ? 2 : 1} />
            ))}
            {/* Labels collide when cases cluster; name each one only when there are few, otherwise the table beside it does. */}
            {points.length <= 4 ? <LabelList dataKey="label" position="top" style={{ fill: 'var(--label-2)', fontSize: 11 }} formatter={(v: unknown) => (String(v).length > 26 ? `${String(v).slice(0, 25)}…` : String(v))} /> : null}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </figure>
  );
}

// ───────────── Sensitivity ─────────────

export type TornadoMetric = 'npv' | 'cashProfit' | 'peakFunding';

/** How far each lever moves the chosen figure from the base case. Widest lever first. */
export function Tornado({ levers, base, metric }: { levers: Lever[]; base: number; metric: TornadoMetric }) {
  const reduce = useReducedMotion();
  const rows = levers
    .map((l) => ({ key: l.key, label: l.label, lowLabel: l.low.label, highLabel: l.high.label, low: l.low[metric] - base, high: l.high[metric] - base }))
    .sort((a, b) => Math.max(Math.abs(b.low), Math.abs(b.high)) - Math.max(Math.abs(a.low), Math.abs(a.high)));
  const extent = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.low), Math.abs(r.high)]));
  const ticks = niceTicks(-extent, extent, 4);
  // For peak funding, a rise is bad; for the others, a rise is good.
  const good = (v: number) => (metric === 'peakFunding' ? v <= 0 : v >= 0);
  return (
    <figure role="img" aria-label={`Sensitivity: ${rows.map((r) => `${r.label}: ${r.lowLabel} ${formatRand(r.low)}, ${r.highLabel} ${formatRand(r.high)}`).join('; ')}.`}>
      <ResponsiveContainer width="100%" height={rows.length * 44 + 40}>
        <BarChart data={rows} layout="vertical" stackOffset="sign" margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" horizontal={false} />
          <XAxis type="number" domain={[ticks[0]!, ticks.at(-1)!]} ticks={ticks} tickFormatter={(v: number) => (v > 0 ? '+' : '') + formatRandCompact(v)} tick={axisTick} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="label" width={170} tick={{ fill: 'var(--label)', fontSize: 12 }} tickLine={false} axisLine={false} />
          <ReferenceLine x={0} stroke="var(--label-2)" />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={(p) => {
              const r = p.active && p.payload?.[0] ? (p.payload[0].payload as (typeof rows)[number]) : null;
              return r ? (
                <Tip
                  title={r.label}
                  rows={[
                    { label: r.lowLabel, value: (r.low > 0 ? '+' : '') + formatRand(r.low) },
                    { label: r.highLabel, value: (r.high > 0 ? '+' : '') + formatRand(r.high) },
                  ]}
                />
              ) : null;
            }}
          />
          <Bar dataKey="low" stackId="t" isAnimationActive={!reduce}>
            {rows.map((r) => (
              <Cell key={r.key} fill={good(r.low) ? 'var(--positive)' : 'var(--negative)'} fillOpacity={0.8} />
            ))}
          </Bar>
          <Bar dataKey="high" stackId="t" isAnimationActive={!reduce}>
            {rows.map((r) => (
              <Cell key={r.key} fill={good(r.high) ? 'var(--positive)' : 'var(--negative)'} fillOpacity={0.8} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

// ───────────── Portfolio ─────────────

export interface BubblePoint {
  id: string;
  label: string;
  peakFunding: number;
  value: number;
  revenue: number;
  colour: string;
}

/** Every opportunity: what it needs (peak funding) against what it is worth, sized by revenue. */
export function PortfolioBubbles({ points, valueLabel, height = 340 }: { points: BubblePoint[]; valueLabel: string; height?: number }) {
  const xt = niceTicks(0, Math.max(100_000, ...points.map((p) => p.peakFunding)), 4);
  const yt = niceTicks(Math.min(0, ...points.map((p) => p.value)), Math.max(100_000, ...points.map((p) => p.value)), 4);
  return (
    <figure role="img" aria-label={`Opportunities by peak funding and ${valueLabel}: ${points.map((p) => `${p.label}: peak ${formatRand(p.peakFunding)}, ${valueLabel} ${formatRand(p.value)}, revenue ${formatRand(p.revenue)}`).join('; ')}.`}>
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 40, right: 72, bottom: 20, left: 4 }}>
          <CartesianGrid stroke="var(--separator)" />
          <XAxis type="number" dataKey="peakFunding" domain={[0, xt.at(-1)!]} ticks={xt} tickFormatter={formatRandCompact} tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--separator-strong)' }} label={{ value: 'Peak funding needed →', position: 'insideBottom', offset: -12, fill: 'var(--label-2)', fontSize: 12 }} />
          <YAxis type="number" dataKey="value" domain={[yt[0]!, yt.at(-1)!]} ticks={yt} tickFormatter={formatRandCompact} tick={axisTick} tickLine={false} axisLine={false} width={68} label={{ value: valueLabel, angle: -90, position: 'insideLeft', fill: 'var(--label-2)', fontSize: 12, dy: 40 }} />
          <ZAxis type="number" dataKey="revenue" range={[200, 2400]} />
          <ReferenceLine y={0} stroke="var(--separator-strong)" />
          <Tooltip
            cursor={false}
            content={(p) => {
              const r = p.active && p.payload?.[0] ? (p.payload[0].payload as BubblePoint) : null;
              return r ? (
                <Tip
                  title={r.label}
                  rows={[
                    { label: 'Peak funding', value: formatRand(r.peakFunding) },
                    { label: valueLabel, value: formatRand(r.value) },
                    { label: 'Revenue', value: formatRand(r.revenue) },
                  ]}
                />
              ) : null;
            }}
          />
          <Scatter data={points} isAnimationActive={false}>
            {points.map((p) => (
              <Cell key={p.id} fill={p.colour} fillOpacity={0.7} stroke={p.colour} />
            ))}
            <LabelList dataKey="label" position="top" style={{ fill: 'var(--label)', fontSize: 12, fontWeight: 600 }} />
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </figure>
  );
}

/** A 100% bar of shares by status (confirmed / assumed / to be confirmed). */
export function StatusBar({ shares, label }: { shares: Record<Status, number>; label: string }) {
  const parts: { s: Status; colour: string }[] = [
    { s: 'CONFIRMED', colour: 'var(--positive)' },
    { s: 'ASSUMED', colour: 'var(--caution)' },
    { s: 'TBC', colour: 'var(--negative)' },
  ];
  return (
    <div>
      <div className="mb-1 flex justify-between text-footnote text-label-2">
        <span>{label}</span>
        <span className="num">{formatPercent(shares.CONFIRMED, 0)} confirmed</span>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${label}: ${parts.map((p) => `${STATUS_LABEL[p.s]} ${formatPercent(shares[p.s], 0)}`).join(', ')}`}>
        {parts.map((p) => (shares[p.s] > 0 ? <div key={p.s} style={{ width: `${shares[p.s] * 100}%`, background: p.colour }} /> : null))}
      </div>
      <div className="mt-1 flex gap-3 text-caption text-label-2">
        {parts.map((p) => (
          <span key={p.s} className="flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: p.colour }} aria-hidden />
            {STATUS_LABEL[p.s]} {formatPercent(shares[p.s], 0)}
          </span>
        ))}
      </div>
    </div>
  );
}
