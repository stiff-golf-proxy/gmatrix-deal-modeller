'use client';

import { AlertTriangle, Check, Download, RotateCcw, SlidersHorizontal, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CumulativeChart } from '@/components/charts/CumulativeChart';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Slider } from '@/components/ui/Slider';
import { cn } from '@/components/ui/cn';
import { COMPARED_ROWS, paybackText, verdict, winners, type ComparedRow } from '@/lib/deals/cockpit';
import type { ScenarioDraft } from '@/lib/deals/scenario';
import { cashFlowCsv, NO_SENSITIVITY, SENSITIVITY_RANGE, type Sensitivity } from '@/lib/deals/sensitivity';
import { checkApproval, type ApprovalRules, type ScenarioResult } from '@/lib/engine';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';
import { CashFlowTable } from './CashFlowTable';

export interface CardData {
  draft: ScenarioDraft;
  colour: string;
  /** Live result (with the stress test applied when it is on). */
  result: ScenarioResult | null;
  /** As modelled, for the stress-test deltas. */
  base: ScenarioResult | null;
  error: string | null;
}

const TYPE_LABEL = { SALE: 'Sale', RENTAL: 'Rental', CUSTOM: 'Custom schedule' } as const;

const irrText = (r: ScenarioResult) => (r.irr === null ? (r.irrStatus === 'NO_INVESTMENT' ? 'n/a — no cash invested' : 'n/a') : r.irr > 10 ? 'Over 1 000%' : formatPercent(r.irr, 0));

function rowText(key: ComparedRow['key'], r: ScenarioResult): string {
  switch (key) {
    case 'grossProfit':
      return formatRand(r.grossProfit.total);
    case 'npv':
      return formatRand(r.npv);
    case 'irr':
      return irrText(r);
    case 'payback':
      return paybackText(r);
    case 'peakCash':
      return formatRand(r.peakCashRequirement);
    case 'tcv':
      return formatRand(r.tcv);
    default:
      return '';
  }
}

/** The card's headline: hardware margin on a sale, monthly recurring revenue on a rental. */
function headline(d: ScenarioDraft, r: ScenarioResult) {
  if (d.type === 'SALE') return { label: 'Hardware margin', value: formatPercent(r.grossMargin.hardware), detail: `${formatRand(r.revenue.hardware)} hardware sale · ${formatPercent(r.grossMargin.total)} overall` };
  return { label: 'Monthly recurring revenue', value: formatRand(r.mrr), detail: `${r.units} unit${r.units === 1 ? '' : 's'} · ${r.termMonths} months · ${formatPercent(r.grossMargin.total)} margin` };
}

/** Gross profit split into the hardware sale and the service (annuity) element, with margins. */
export function GpSplit({ r }: { r: ScenarioResult }) {
  const parts = [
    { key: 'hardware', label: 'Sale (hardware)', gp: r.grossProfit.hardware, rev: r.revenue.hardware, margin: r.grossMargin.hardware },
    { key: 'annuity', label: 'Service', gp: r.grossProfit.annuity, rev: r.revenue.annuity, margin: r.grossMargin.annuity },
  ].filter((p) => p.rev !== 0 || p.gp !== 0);
  if (!parts.length) return null;
  return (
    <div className={cn('grid gap-2', parts.length === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
      {parts.map((p) => (
        <div key={p.key} className="rounded-[var(--radius-control)] bg-surface-2 px-3 py-2">
          <div className="text-caption font-medium text-label-2">{p.label} GP</div>
          <Figure value={formatRand(p.gp)} className="block text-headline font-semibold" />
          <div className="num text-caption text-label-2">
            {p.margin === null ? '—' : formatPercent(p.margin)} on {formatRand(p.rev)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A figure that glows briefly whenever its value changes (not on first render). */
export function Figure({ value, className }: { value: string; className?: string }) {
  const prev = useRef(value);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (prev.current !== value) {
      prev.current = value;
      setTick((t) => t + 1);
    }
  }, [value]);
  return (
    <span key={tick} className={cn('num', tick > 0 && 'flash-change', className)}>
      {value}
    </span>
  );
}

/** Change against the as-modelled figure: rand, months (payback) or percentage points (IRR). */
function Delta({ row, now, was }: { row: ComparedRow; now: number | null; was: number | null }) {
  if (now === null || was === null || !Number.isFinite(now) || !Number.isFinite(was)) return null;
  const d = now - was;
  if (Math.abs(d) < (row.key === 'irr' ? 0.0005 : 0.5)) return null;
  const good = row.better === 'high' ? d > 0 : d < 0;
  const size = row.key === 'payback' ? `${Math.abs(d)} month${Math.abs(d) === 1 ? '' : 's'}` : row.key === 'irr' ? `${formatNumber(Math.abs(d) * 100, 1)} pts` : formatRand(Math.abs(d));
  return <span className={cn('num block text-caption font-medium', good ? 'text-positive' : 'text-negative')}>{`${d > 0 ? '▲' : '▼'} ${size}`}</span>;
}

function ResultCard({
  c,
  rules,
  selected,
  wins,
  stressed,
  canStar,
  onStar,
  compared,
}: {
  c: CardData;
  rules: ApprovalRules;
  selected: boolean;
  wins: Partial<Record<ComparedRow['key'], 'SALE' | 'RENTAL'>>;
  stressed: boolean;
  canStar: boolean;
  onStar: () => void;
  compared: boolean;
}) {
  const r = c.result;
  const side = c.draft.type === 'SALE' ? 'SALE' : 'RENTAL';
  const approval = r ? checkApproval(r, rules) : null;
  const h = r ? headline(c.draft, r) : null;
  return (
    <article aria-label={`${TYPE_LABEL[c.draft.type]} results`} className={cn('flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:p-5', selected && 'ring-2 ring-accent')}>
      <header className="flex items-start gap-2">
        <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: c.colour }} aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-headline font-semibold">{TYPE_LABEL[c.draft.type]}</h3>
          <p className="truncate text-caption text-label-2">{c.draft.name}</p>
        </div>
        <button
          type="button"
          onClick={onStar}
          disabled={!canStar || selected}
          aria-pressed={selected}
          aria-label={selected ? `${c.draft.name} is used for the proposal` : `Use ${c.draft.name} for the proposal`}
          title={selected ? 'Used for the proposal and pipeline' : 'Use for proposal'}
          className={cn('flex size-11 shrink-0 items-center justify-center rounded-full', selected ? 'text-accent' : 'text-label-3 hover:bg-surface-2 hover:text-label disabled:hover:bg-transparent')}
        >
          <Star className={cn('size-5', selected && 'fill-current')} aria-hidden />
        </button>
      </header>

      {r && h ? (
        <>
          <div>
            <div className="text-footnote font-medium text-label-2">{h.label}</div>
            <Figure value={h.value} className="block text-[30px] font-semibold leading-9 tracking-tight" />
            <div className="text-footnote text-label-2">{h.detail}</div>
          </div>
          <GpSplit r={r} />
          <dl className="space-y-0.5 border-t border-separator pt-2 text-subhead">
            {COMPARED_ROWS.map((row) => {
              const won = compared && wins[row.key] === side;
              return (
                <div key={row.key} className={cn('-mx-2 flex items-start justify-between gap-2 rounded-lg px-2 py-1', won && 'bg-positive-soft')}>
                  <dt className={cn(row.key === 'peakCash' ? 'font-semibold text-label' : 'text-label-2')}>{row.label}</dt>
                  <dd className="text-right">
                    <span className="inline-flex items-center gap-1">
                      {won ? (
                        <>
                          <Check className="size-3.5 text-positive" strokeWidth={3} aria-hidden />
                          <span className="sr-only">(better) </span>
                        </>
                      ) : null}
                      <Figure value={rowText(row.key, r)} className={cn(row.key === 'peakCash' && 'font-semibold', won && 'font-semibold')} />
                    </span>
                    {stressed && c.base ? <Delta row={row} now={row.value(r)} was={row.value(c.base)} /> : null}
                  </dd>
                </div>
              );
            })}
          </dl>
          {approval?.required ? (
            <div className="space-y-1 rounded-[var(--radius-control)] bg-caution-soft p-2.5">
              <Badge tone="caution">Needs approval</Badge>
              <ul className="space-y-0.5 text-footnote text-label">
                {approval.reasons.map((x) => (
                  <li key={x.rule}>{x.rule === 'MARGIN_FLOOR' ? x.message : x.rule === 'PEAK_CASH' ? `Peak cash ${formatRand(x.actual)} is over the ${formatRand(x.limit)} limit.` : `Contract value ${formatRand(x.actual)} is over the ${formatRand(x.limit)} threshold.`}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div>
              <Badge tone="positive">Within approval limits</Badge>
            </div>
          )}
          {r.warnings.length ? (
            <ul className="space-y-1">
              {r.warnings.map((w) => (
                <li key={w} className="flex gap-1.5 text-footnote text-caution">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {w}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="text-subhead text-label-2">{c.error ?? 'Add hardware to see results.'}</p>
      )}
    </article>
  );
}

export function CockpitResults({
  cards,
  rules,
  selectedId,
  editable,
  onStar,
  stress,
  onStress,
  flash,
}: {
  cards: CardData[];
  rules: ApprovalRules;
  selectedId: string;
  editable: boolean;
  onStar: (id: string) => void;
  stress: { on: boolean; values: Sensitivity };
  onStress: (s: { on: boolean; values: Sensitivity }) => void;
  flash?: boolean;
}) {
  const live = cards.filter((c): c is CardData & { result: ScenarioResult } => !!c.result);
  const sale = live.find((c) => c.draft.type === 'SALE')?.result ?? null;
  const rental = live.find((c) => c.draft.type !== 'SALE')?.result ?? null;
  const compared = live.length === 2;
  const wins = compared ? winners(sale, rental) : {};
  const line = verdict(live[0] ? { type: live[0].draft.type, result: live[0].result } : null, live[1] ? { type: live[1].draft.type, result: live[1].result } : null);
  const stressed = stress.on && (stress.values.quantityPct !== 0 || stress.values.monthlyFeePct !== 0 || stress.values.costPct !== 0);
  const [tableId, setTableId] = useState(cards[0]?.draft.id ?? '');
  const table = cards.find((c) => c.draft.id === tableId) ?? cards[0];

  const downloadCsv = (c: CardData) => {
    if (!c.result) return;
    const blob = new Blob([cashFlowCsv(c.draft.name, c.result.months)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${c.draft.name.replace(/[^\w-]+/g, '-')}-cash-flow.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section aria-label="Results" className={cn('space-y-4 rounded-[var(--radius-card)] ring-2 ring-transparent transition-[box-shadow,--tw-ring-color] duration-700', flash && 'ring-accent')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-footnote text-label-2">{stressed ? 'Stress test on: figures show the what-if. Nothing is saved.' : 'Live results from the calculation engine. All figures exclude VAT.'}</p>
        <Button variant={stress.on ? 'primary' : 'secondary'} className="min-h-9 px-3 text-footnote" aria-expanded={stress.on} onClick={() => onStress({ on: !stress.on, values: stress.on ? NO_SENSITIVITY : stress.values })}>
          <SlidersHorizontal className="size-4" aria-hidden /> Stress test
        </Button>
      </div>

      {stress.on ? (
        <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
          <div className="grid gap-4 sm:grid-cols-3">
            {(Object.keys(SENSITIVITY_RANGE) as (keyof Sensitivity)[]).map((k) => (
              <Slider
                key={k}
                label={`${SENSITIVITY_RANGE[k].label} change`}
                value={stress.values[k]}
                min={SENSITIVITY_RANGE[k].min}
                max={SENSITIVITY_RANGE[k].max}
                step={SENSITIVITY_RANGE[k].step}
                neutral={0}
                display={stress.values[k] === 0 ? 'As modelled' : `${stress.values[k] > 0 ? '+' : ''}${stress.values[k]}%`}
                onChange={(v) => onStress({ on: true, values: { ...stress.values, [k]: v } })}
              />
            ))}
          </div>
          <div className="mt-2 flex justify-end">
            <Button variant="plain" className="min-h-9" disabled={!stressed} onClick={() => onStress({ on: true, values: NO_SENSITIVITY })}>
              <RotateCcw className="size-4" aria-hidden /> Reset
            </Button>
          </div>
        </div>
      ) : null}

      <div className={cn('grid gap-3', cards.length > 1 && 'grid-cols-1 sm:grid-cols-2')}>
        {cards.map((c) => (
          <ResultCard key={c.draft.id} c={c} rules={rules} selected={c.draft.id === selectedId} wins={wins} stressed={stressed} canStar={editable} onStar={() => onStar(c.draft.id)} compared={compared} />
        ))}
      </div>

      {line ? (
        <p className="rounded-[var(--radius-card)] bg-accent-soft px-4 py-3 text-body font-medium text-label" aria-live="polite">
          {line}
        </p>
      ) : null}

      <section className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-headline font-semibold">Cumulative cash flow</h2>
          <p className="text-footnote text-label-2">The lowest point is the peak cash need; the dot marks payback.</p>
        </div>
        {live.length ? (
          <CumulativeChart
            height={260}
            series={live.map((c) => ({ id: c.draft.id, name: TYPE_LABEL[c.draft.type], colour: c.colour, cumulative: c.result.months.map((m) => m.cumulative), emphasis: c.draft.id === selectedId, paybackMonth: c.result.paybackMonth }))}
          />
        ) : (
          <p className="py-10 text-center text-subhead text-label-2">Add hardware to see the cash flow.</p>
        )}
      </section>

      <div className="rounded-[var(--radius-card)] bg-surface px-4 shadow-card sm:px-5">
        <Disclosure label="Month by month" summary="Cash flow table and CSV export">
          <div className="space-y-3 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {cards.length > 1 ? <SegmentedControl label="Scenario for the table" value={table?.draft.id ?? ''} onChange={setTableId} segments={cards.map((c) => ({ value: c.draft.id, label: TYPE_LABEL[c.draft.type] }))} /> : <span />}
              <div className="flex flex-wrap gap-2">
                {cards.map((c) => (
                  <Button key={c.draft.id} variant="secondary" className="min-h-9 px-3 text-footnote" onClick={() => downloadCsv(c)} disabled={!c.result}>
                    <Download className="size-4" aria-hidden /> {cards.length > 1 ? `${TYPE_LABEL[c.draft.type]} CSV` : 'Export CSV'}
                  </Button>
                ))}
              </div>
            </div>
            {table?.result ? <CashFlowTable result={table.result} /> : null}
          </div>
        </Disclosure>
      </div>
    </section>
  );
}

/** iPad portrait and phones: headline and peak cash for each structure, pinned while the controls scroll. */
export function ResultsSummaryBar({ cards }: { cards: CardData[] }) {
  return (
    <div className="glass sticky bottom-14 z-20 -mx-4 border-t border-separator px-4 py-2.5 md:bottom-0 md:-mx-8 md:px-8 lg:hidden" aria-label="Results summary">
      <div className={cn('grid gap-3', cards.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
        {cards.map((c) => {
          const r = c.result;
          return (
            <div key={c.draft.id} className="min-w-0">
              <div className="flex items-center gap-1.5 text-caption font-semibold text-label-2">
                <span className="size-2 rounded-full" style={{ background: c.colour }} aria-hidden />
                {TYPE_LABEL[c.draft.type]}
              </div>
              {r ? (
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <Figure value={c.draft.type === 'SALE' ? formatPercent(r.grossMargin.hardware) : formatRand(r.mrr)} className="text-headline font-semibold" />
                  <span className="text-caption text-label-2">
                    {c.draft.type === 'SALE' ? 'margin' : '/ month'} · peak cash <Figure value={formatRand(r.peakCashRequirement)} className="font-semibold text-label" />
                  </span>
                </div>
              ) : (
                <div className="text-footnote text-label-2">—</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
