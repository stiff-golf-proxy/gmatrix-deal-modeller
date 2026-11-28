'use client';

import { Download, RotateCcw, SlidersHorizontal, Star } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { CumulativeChart } from '@/components/charts/CumulativeChart';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { toEngineInput, type ScenarioDraft } from '@/lib/deals/scenario';
import { applySensitivity, cashFlowCsv, NO_SENSITIVITY, SENSITIVITY_RANGE, seriesColours, type Sensitivity } from '@/lib/deals/sensitivity';
import { compareScenarios, runScenario, type ScenarioResult } from '@/lib/engine';
import { formatMonths, formatNumber, formatPercent, formatRand } from '@/lib/format';

interface Computed {
  draft: ScenarioDraft;
  colour: string;
  result: ScenarioResult | null;
  base: ScenarioResult | null;
}

function safeRun(d: ScenarioDraft): ScenarioResult | null {
  try {
    return d.lines.length ? runScenario(toEngineInput(d)) : null;
  } catch {
    return null;
  }
}

const irrText = (r: ScenarioResult) => (r.irr === null ? 'n/a' : r.irr > 10 ? 'Over 1 000%' : formatPercent(r.irr, 0));

export function ComparisonView({ scenarios, selectedId }: { scenarios: ScenarioDraft[]; selectedId: string }) {
  const [sens, setSens] = useState<Sensitivity>(NO_SENSITIVITY);
  const [showSens, setShowSens] = useState(false);
  const [tableId, setTableId] = useState(selectedId || scenarios[0]?.id || '');
  const adjusted = sens.quantityPct !== 0 || sens.monthlyFeePct !== 0 || sens.costPct !== 0;

  const colours = useMemo(() => seriesColours(scenarios.map((s) => s.type)), [scenarios]);
  const base = useMemo(() => scenarios.map(safeRun), [scenarios]);
  const computed: Computed[] = useMemo(
    () => scenarios.map((d, i) => ({ draft: d, colour: colours[i]!, base: base[i]!, result: adjusted ? safeRun(applySensitivity(d, sens)) : base[i]! })),
    [scenarios, colours, base, sens, adjusted],
  );
  const live = computed.filter((c): c is Computed & { result: ScenarioResult } => !!c.result);
  const summary = compareScenarios(live.map((c) => ({ id: c.draft.id, name: c.draft.name, result: c.result })));
  const tableRow = computed.find((c) => c.draft.id === tableId) ?? computed[0];

  const downloadCsv = () => {
    if (!tableRow?.result) return;
    const blob = new Blob([cashFlowCsv(tableRow.draft.name, tableRow.result.months)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${tableRow.draft.name.replace(/[^\w-]+/g, '-')}-cash-flow.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-subhead text-label-2">{adjusted ? 'Showing what-if results. Nothing is saved until you change the deal itself.' : 'All figures excl. VAT, from the calculation engine.'}</p>
        <Button variant={showSens ? 'primary' : 'secondary'} onClick={() => setShowSens((v) => !v)} aria-expanded={showSens}>
          <SlidersHorizontal className="size-4" aria-hidden /> Sensitivity
        </Button>
      </div>

      {showSens ? (
        <section aria-label="Sensitivity" className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
          <div className="grid gap-6 md:grid-cols-3">
            {(Object.keys(SENSITIVITY_RANGE) as (keyof Sensitivity)[]).map((k) => (
              <Slider key={k} label={SENSITIVITY_RANGE[k].label} value={sens[k]} min={SENSITIVITY_RANGE[k].min} max={SENSITIVITY_RANGE[k].max} step={SENSITIVITY_RANGE[k].step} onChange={(v) => setSens((s) => ({ ...s, [k]: v }))} />
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <Button variant="plain" disabled={!adjusted} onClick={() => setSens(NO_SENSITIVITY)}>
              <RotateCcw className="size-4" aria-hidden /> Reset
            </Button>
          </div>
        </section>
      ) : null}

      <div className={cn('grid gap-4', computed.length >= 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : computed.length === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2')}>
        {computed.map((c) => (
          <ScenarioCard key={c.draft.id} c={c} selected={c.draft.id === selectedId} bestNpv={summary.bestNpvId === c.draft.id && live.length > 1} lowestCash={summary.lowestPeakCashId === c.draft.id && live.length > 1} adjusted={adjusted} />
        ))}
      </div>

      <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <h2 className="text-headline font-semibold">Cumulative cash flow</h2>
        <p className="mb-3 text-footnote text-label-2">Where each structure sits month by month. The lowest point is the peak cash need.</p>
        {live.length ? (
          <CumulativeChart series={live.map((c) => ({ id: c.draft.id, name: c.draft.name, colour: c.colour, cumulative: c.result.months.map((m) => m.cumulative), emphasis: c.draft.id === summary.bestNpvId }))} />
        ) : (
          <p className="py-10 text-center text-subhead text-label-2">Add products to a scenario to see its cash flow.</p>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-headline font-semibold">Month by month</h2>
          <div className="flex flex-wrap items-center gap-2">
            {computed.length > 1 ? <SegmentedControl label="Scenario for the table" value={tableRow?.draft.id ?? ''} onChange={setTableId} segments={computed.map((c) => ({ value: c.draft.id, label: c.draft.name }))} /> : null}
            <Button variant="secondary" onClick={downloadCsv} disabled={!tableRow?.result}>
              <Download className="size-4" aria-hidden /> Export CSV
            </Button>
          </div>
        </div>
        {tableRow?.result ? <CashFlowTable result={tableRow.result} /> : null}
      </section>
    </div>
  );
}

function Delta({ now, was, invert }: { now: number; was: number; invert?: boolean }) {
  const d = now - was;
  if (Math.abs(d) < 0.5) return null;
  const good = invert ? d < 0 : d > 0;
  return <span className={cn('num ml-1 text-caption font-medium', good ? 'text-positive' : 'text-negative')}>{`${d > 0 ? '▲' : '▼'} ${formatRand(Math.abs(d))}`}</span>;
}

function ScenarioCard({ c, selected, bestNpv, lowestCash, adjusted }: { c: Computed; selected: boolean; bestNpv: boolean; lowestCash: boolean; adjusted: boolean }) {
  const r = c.result;
  return (
    <article className={cn('flex flex-col gap-3 rounded-[var(--radius-card)] bg-surface p-5 shadow-card', bestNpv && 'ring-2 ring-accent')} aria-label={c.draft.name}>
      <header className="flex items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.colour }} aria-hidden />
        <h3 className="min-w-0 flex-1 truncate text-subhead font-semibold">{c.draft.name}</h3>
        {selected ? <Star className="size-4 shrink-0 fill-current text-label-2" aria-label="Selected for proposal" /> : null}
      </header>
      {r ? (
        <>
          <div>
            <div className="text-footnote text-label-2">NPV</div>
            <div className="num text-title-2 font-semibold">{formatRand(r.npv)}</div>
            {adjusted && c.base ? <Delta now={r.npv} was={c.base.npv} /> : null}
          </div>
          <dl className="space-y-1.5 text-subhead">
            <Row label="Peak cash need" value={formatRand(r.peakCashRequirement)} strong extra={adjusted && c.base ? <Delta now={r.peakCashRequirement} was={c.base.peakCashRequirement} invert /> : null} />
            <Row label="Gross margin" value={formatPercent(r.grossMargin.total)} />
            <Row label={r.type === 'SALE' ? 'Platform MRR' : 'MRR'} value={formatRand(r.mrr)} />
            <Row label="Payback" value={formatMonths(r.paybackMonth)} />
            <Row label="IRR" value={irrText(r)} />
            <Row label="Contract value" value={formatRand(r.tcv)} />
            <Row label="Units" value={formatNumber(r.units)} />
          </dl>
          <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
            {bestNpv ? <Badge tone="positive">Best NPV</Badge> : null}
            {lowestCash ? <Badge tone="positive">Lowest cash need</Badge> : null}
          </div>
        </>
      ) : (
        <p className="text-subhead text-label-2">No results yet — add a product.</p>
      )}
    </article>
  );
}

function Row({ label, value, strong, extra }: { label: string; value: string; strong?: boolean; extra?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className={strong ? 'font-semibold' : 'text-label-2'}>{label}</dt>
      <dd className={cn('num text-right', strong && 'font-semibold')}>
        {value}
        {extra}
      </dd>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <label htmlFor={id} className="text-subhead font-medium">
          {label}
        </label>
        <span className={cn('num text-subhead', value === 0 ? 'text-label-2' : 'font-semibold')}>{value === 0 ? 'As modelled' : `${value > 0 ? '+' : ''}${value}%`}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={value === 0 ? 'as modelled' : `${value > 0 ? 'plus' : 'minus'} ${Math.abs(value)} percent`}
        className="h-11 w-full cursor-pointer accent-[var(--accent)]"
      />
      <div className="flex justify-between text-caption text-label-2">
        <span>{min}%</span>
        <span>+{max}%</span>
      </div>
    </div>
  );
}

function CashFlowTable({ result }: { result: ScenarioResult }) {
  const cols = [
    ['Hardware in', (m: ScenarioResult['months'][number]) => m.inflowHardware],
    ['Annuity in', (m: ScenarioResult['months'][number]) => m.inflowAnnuity],
    ['Out', (m: ScenarioResult['months'][number]) => -m.outflow],
    ['Net', (m: ScenarioResult['months'][number]) => m.net],
    ['Cumulative', (m: ScenarioResult['months'][number]) => m.cumulative],
  ] as const;
  return (
    <div className="max-h-[480px] overflow-auto rounded-[var(--radius-card)] bg-surface shadow-card">
      <table className="w-full min-w-[560px] text-subhead">
        <caption className="sr-only">Monthly cash flow, rand excluding VAT</caption>
        <thead className="glass sticky top-0">
          <tr className="text-footnote text-label-2">
            <th scope="col" className="px-4 py-2.5 text-left font-medium">
              Month
            </th>
            {cols.map(([h]) => (
              <th key={h} scope="col" className="px-4 py-2.5 text-right font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-separator">
          {result.months.map((m) => (
            <tr key={m.month} className={cn(m.month === result.peakCashMonth && 'bg-caution-soft', m.month === result.paybackMonth && result.paybackMonth > 0 && 'bg-positive-soft')}>
              <th scope="row" className="num px-4 py-2 text-left font-normal text-label-2">
                {m.month}
                {m.month === result.peakCashMonth ? <span className="sr-only"> (peak cash need)</span> : null}
              </th>
              {cols.map(([h, f]) => {
                const v = f(m);
                return (
                  <td key={h} className={cn('num px-4 py-2 text-right', v < 0 && 'text-negative', h === 'Cumulative' && 'font-medium')}>
                    {Math.abs(v) < 0.005 ? '—' : formatRand(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
