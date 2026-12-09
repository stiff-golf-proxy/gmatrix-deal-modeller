'use client';

import { Download, Sparkles, Star } from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { saveOptionsModel } from '@/app/actions/options';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Slider } from '@/components/ui/Slider';
import { cn } from '@/components/ui/cn';
import { combinedUpfront, customerPrice, KIND_DESCRIPTION, KIND_LABEL, OPTION_TERMS, priceAtTarget, reshapeOption, runOption, targetPrice, targetServiceFee, unitCost, type DealOption, type OptionKind, type OptionResult, type OptionsModel } from '@/lib/deals/options';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type Row = { o: DealOption; r: OptionResult };
const KIND_ORDER: OptionKind[] = ['COMBINED', 'SERVICE', 'SALE'];
const SHORT: Record<OptionKind, string> = { COMBINED: 'Combined', SERVICE: 'Lease', SALE: 'Sale' };
const Rm = (v: number) => `${v < 0 ? '−' : ''}R ${(Math.abs(v) / 1e6).toFixed(1)}m`;
const pct = (v: number | null) => (v === null ? '—' : formatPercent(v));

/**
 * The deal's three options (lib/deals/options) on one set of costs: each can be a lease, a sale
 * plus service, or combined (hardware near cost, a higher monthly). Edits recompute instantly and
 * autosave after 700 ms; the PDF buttons flush any pending save first.
 */
export function OptionsModelView({ dealId, initial, editable, onSaveStateChange }: { dealId: string; initial: OptionsModel; editable: boolean; onSaveStateChange?: (s: SaveState, message?: string) => void }) {
  const [m, setM] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(m);
  const [downloading, setDownloading] = useState<string | null>(null);

  const save = useCallback(async () => {
    timer.current = null;
    onSaveStateChange?.('saving');
    const r = await saveOptionsModel(dealId, latest.current);
    onSaveStateChange?.(r.ok ? 'saved' : 'error', r.ok ? undefined : r.error);
    return r.ok;
  }, [dealId, onSaveStateChange]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const update = (fn: (p: OptionsModel) => OptionsModel) => {
    if (!editable) return;
    const n = fn(latest.current);
    latest.current = n;
    setM(n);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 700);
  };
  const setOption = (id: string, patch: Partial<DealOption>) => update((p) => ({ ...p, options: p.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) }));
  const setCost = (k: keyof OptionsModel['costs'], v: number) => update((p) => ({ ...p, costs: { ...p.costs, [k]: v } }));

  const download = async (audience: 'internal' | 'customer') => {
    setDownloading(audience);
    try {
      if (timer.current) {
        clearTimeout(timer.current);
        if (!(await save())) return;
      }
      window.location.href = `/api/deals/${dealId}/options-pdf${audience === 'customer' ? '?audience=customer' : ''}`;
    } finally {
      setTimeout(() => setDownloading(null), 1500);
    }
  };

  const rows = useMemo<Row[]>(() => m.options.map((o) => ({ o, r: runOption(m, o) })), [m]);
  const bestId = rows.reduce((b, x) => (x.r.gp.total > b.r.gp.total ? x : b), rows[0]!).o.id;

  return (
    <section aria-labelledby="options-title" className="mb-8 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 id="options-title" className="text-title-2 font-semibold">
            Deal options
          </h2>
          <p className="text-subhead text-label-2">Three ways to structure the deal on one set of costs. Excluding VAT.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => download('customer')} loading={downloading === 'customer'}>
            <Download className="size-4" aria-hidden /> Customer PDF
          </Button>
          <Button onClick={() => download('internal')} loading={downloading === 'internal'}>
            <Download className="size-4" aria-hidden /> Internal PDF
          </Button>
        </div>
      </div>

      {/* What drives every option */}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:px-5">
        <NumberField label="Units" value={m.units} integer min={1} decimals={0} onChange={(n) => update((p) => ({ ...p, units: n }))} disabled={!editable} className="w-32" />
        <Slider label="Target gross profit" value={m.targetGpPct} min={10} max={70} step={1} display={`${m.targetGpPct}%`} onChange={(v) => update((p) => ({ ...p, targetGpPct: v }))} disabled={!editable} className="w-full max-w-64" />
        {editable ? (
          <Button variant="secondary" onClick={() => update((p) => priceAtTarget({ ...p, serviceFee: targetServiceFee(p) }))}>
            <Sparkles className="size-4" aria-hidden /> Price all three at {m.targetGpPct}%
          </Button>
        ) : null}
        <p className="basis-full px-1 text-caption text-label-2 lg:ml-auto lg:basis-auto lg:text-right">
          Cost per unit {formatRand(unitCost(m))} · cost to serve {formatRand(m.costs.serveMonthly, 2)} a month
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {rows.map(({ o, r }) => (
          <OptionCard
            key={o.id}
            m={m}
            o={o}
            r={r}
            best={o.id === bestId}
            starred={m.starredId === o.id}
            editable={editable}
            setOption={setOption}
            reshape={(patch) => update((p) => reshapeOption(p, o.id, patch))}
            onStar={() => update((p) => ({ ...p, starredId: p.starredId === o.id ? null : o.id }))}
          />
        ))}
      </div>

      <Comparison m={m} rows={rows} bestId={bestId} />

      <CostsPanel m={m} editable={editable} setCost={setCost} setServiceFee={(n) => update((p) => ({ ...p, serviceFee: n }))} />
    </section>
  );
}

function OptionCard({ m, o, r, best, starred, editable, setOption, reshape, onStar }: { m: OptionsModel; o: DealOption; r: OptionResult; best: boolean; starred: boolean; editable: boolean; setOption: (id: string, p: Partial<DealOption>) => void; reshape: (p: Partial<Pick<DealOption, 'kind' | 'termMonths'>>) => void; onStar: () => void }) {
  const combined = o.kind === 'COMBINED';
  const letter = o.label.replace(/^Option\s+/i, '').slice(0, 2);
  const target = targetPrice(m, o);
  const priced = o.kind === 'SALE' ? o.salePrice : o.monthlyFee;
  const price = customerPrice(m, o);
  return (
    <article aria-label={o.label} className={cn('flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card', starred && 'ring-2 ring-accent')}>
      <header className={cn('flex items-center gap-3 py-3 pl-4 pr-2', combined ? 'bg-accent-soft' : 'border-b border-separator')}>
        <span aria-hidden className={cn('flex size-9 shrink-0 items-center justify-center rounded-full text-headline font-semibold', combined ? 'bg-accent text-accent-text' : 'bg-surface-2 text-label')}>
          {letter}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-headline font-semibold">
            {o.label} <span className={cn('font-medium', combined ? 'text-accent' : 'text-label-2')}>· {KIND_LABEL[o.kind]}</span>
          </h3>
          <p className="text-caption text-label-2">{[starred && 'Put forward', best && 'Most gross profit'].filter(Boolean).join(' · ') || `${o.termMonths} months`}</p>
        </div>
        <button
          type="button"
          onClick={onStar}
          disabled={!editable}
          aria-pressed={starred}
          aria-label={starred ? `Stop putting ${o.label} forward` : `Put ${o.label} forward`}
          title={starred ? 'Put forward to the customer' : 'Put this option forward'}
          className={cn('flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-60', starred ? 'text-accent' : 'text-label-3 hover:bg-surface-2 hover:text-label')}
        >
          <Star className={cn('size-5', starred && 'fill-current')} aria-hidden />
        </button>
      </header>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {editable ? (
          <>
            <SegmentedControl label={`${o.label} structure`} value={o.kind} onChange={(k) => reshape({ kind: k })} segments={KIND_ORDER.map((k) => ({ value: k, label: SHORT[k] }))} />
            <SegmentedControl label={`${o.label} term`} value={String(o.termMonths)} onChange={(t) => reshape({ termMonths: Number(t) })} segments={OPTION_TERMS.map((t) => ({ value: String(t), label: `${t} months` }))} />
          </>
        ) : null}
        <p className="min-h-10 text-footnote text-label-2">{KIND_DESCRIPTION[o.kind]}</p>

        {o.kind === 'SERVICE' ? (
          <NumberField label="Monthly fee" prefix="R" value={o.monthlyFee} onChange={(n) => setOption(o.id, { monthlyFee: n })} disabled={!editable} hint={`${formatRand(r.hardwarePrice)} hardware rental + ${formatRand(m.serviceFee)} service`} />
        ) : o.kind === 'SALE' ? (
          <NumberField label="Price per unit" prefix="R" value={o.salePrice} onChange={(n) => setOption(o.id, { salePrice: n })} disabled={!editable} hint={`Then the ${formatRand(m.serviceFee)} service fee a month`} />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Hardware at cost +" suffix="%" value={o.markupPct} max={500} decimals={0} onChange={(n) => setOption(o.id, { markupPct: n })} disabled={!editable} hint={`= ${formatRand(combinedUpfront(m, o))} a unit`} />
            <NumberField label="Monthly fee" prefix="R" value={o.monthlyFee} onChange={(n) => setOption(o.id, { monthlyFee: n })} disabled={!editable} hint={`${formatRand(o.monthlyFee - m.serviceFee)} above service`} />
          </div>
        )}
        {editable && priced !== target ? (
          <button type="button" onClick={() => setOption(o.id, o.kind === 'SALE' ? { salePrice: target } : { monthlyFee: target })} className="-mt-1 min-h-9 self-start px-1 text-footnote font-medium text-accent">
            Use {formatRand(target)}, the price at {m.targetGpPct}%
          </button>
        ) : null}

        <div className="mt-auto rounded-[var(--radius-control)] bg-surface-2 px-3 py-2.5">
          <div className="text-caption font-medium text-label-2">Customer pays per unit</div>
          <div className="num text-title-3 font-semibold">
            {price.upfront ? (
              <>
                {formatRand(price.upfront)}
                <span className="font-normal text-label-2"> + </span>
              </>
            ) : null}
            {formatRand(price.monthly)}
            <span className="text-subhead font-normal text-label-2"> a month</span>
          </div>
          <div className="num mt-1.5 flex items-baseline justify-between gap-2 border-t border-separator pt-1.5 text-subhead">
            <span className="text-label-2">Gross profit</span>
            <span className={cn('font-semibold', best && 'text-positive', r.gp.total < 0 && 'text-negative')}>
              {Rm(r.gp.total)} · {pct(r.margin.total)}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

function Comparison({ m, rows, bestId }: { m: OptionsModel; rows: Row[]; bestId: string }) {
  const maxGp = Math.max(1, ...rows.map(({ r }) => Math.max(0, r.gp.hardware) + Math.max(0, r.gp.service)));
  type Line = { label: string; get: (x: Row) => ReactNode; strong?: boolean };
  const groups: { title: string; lines: Line[] }[] = [
    {
      title: 'Customer pays',
      lines: [
        { label: 'Upfront per unit', get: ({ o }) => (customerPrice(m, o).upfront ? formatRand(customerPrice(m, o).upfront) : 'Nothing') },
        { label: 'Monthly per unit', get: ({ o }) => formatRand(customerPrice(m, o).monthly) },
        { label: 'Term', get: ({ o }) => `${o.termMonths} months` },
        { label: 'Contract value', get: ({ r }) => formatRand(r.revenue.total), strong: true },
      ],
    },
    {
      title: 'Revenue',
      lines: [
        { label: 'Hardware', get: ({ r }) => formatRand(r.revenue.hardware) },
        { label: 'Service', get: ({ r }) => formatRand(r.revenue.service) },
      ],
    },
    {
      title: 'Costs',
      lines: [
        { label: 'Hardware', get: ({ r }) => formatRand(r.costs.hardware) },
        { label: 'Development', get: ({ r }) => formatRand(r.costs.development) },
        { label: 'Cost of capital', get: ({ r }) => (r.costs.capital ? formatRand(r.costs.capital) : '—') },
        { label: 'Cost to serve', get: ({ r }) => formatRand(r.costs.serve) },
        { label: 'Total costs', get: ({ r }) => formatRand(r.costs.total), strong: true },
      ],
    },
    {
      title: 'Gross profit',
      lines: [
        { label: 'Hardware', get: ({ r }) => <Gp v={r.gp.hardware} mg={r.margin.hardware} /> },
        { label: 'Service', get: ({ r }) => <Gp v={r.gp.service} mg={r.margin.service} /> },
        {
          label: 'Total',
          strong: true,
          get: ({ o, r }) => (
            <span className={cn(o.id === bestId && 'text-positive', r.gp.total < 0 && 'text-negative')}>
              <Gp v={r.gp.total} mg={r.margin.total} />
            </span>
          ),
        },
      ],
    },
    {
      title: 'Cash',
      lines: [
        { label: 'Cash out before payback', get: ({ r }) => (r.peakCash ? formatRand(r.peakCash) : 'None') },
        { label: 'Payback', get: ({ r }) => (r.paybackMonth === 0 ? 'On delivery' : r.paybackMonth ? `Month ${r.paybackMonth}` : 'Not within term') },
      ],
    },
  ];
  const tint = (o: DealOption) => o.kind === 'COMBINED' && 'bg-accent-soft/50';
  return (
    <div className="rounded-[var(--radius-card)] bg-surface shadow-card">
      <div className="px-4 pt-4 sm:px-5">
        <h3 className="text-headline font-semibold">Compare the three</h3>
        <p className="text-footnote text-label-2">Whole deal over each option’s term, {formatNumber(m.units)} units.</p>
      </div>
      <div className="overflow-x-auto px-2 pb-3 sm:px-3">
        <table className="w-full min-w-[36rem] border-separate border-spacing-0 text-subhead">
          <thead>
            <tr>
              <th scope="col" className="w-[28%] px-2 py-3 text-left">
                <span className="sr-only">Line</span>
              </th>
              {rows.map(({ o, r }) => (
                <th key={o.id} scope="col" className={cn('rounded-t-[var(--radius-control)] px-2 py-3 text-right align-bottom font-semibold', tint(o))}>
                  <div>{o.label}</div>
                  <div className="text-caption font-normal text-label-2">
                    {KIND_LABEL[o.kind]} · {o.termMonths} months
                  </div>
                  <div className="ml-auto mt-2 flex h-2 w-full max-w-40 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Gross profit ${Rm(r.gp.total)}: hardware ${Rm(r.gp.hardware)}, service ${Rm(r.gp.service)}`}>
                    <span className="h-full bg-accent" style={{ width: `${(Math.max(0, r.gp.hardware) / maxGp) * 100}%` }} />
                    <span className="h-full bg-positive" style={{ width: `${(Math.max(0, r.gp.service) / maxGp) * 100}%` }} />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.title}>
                <tr>
                  <th scope="colgroup" colSpan={4} className="px-2 pb-1 pt-4 text-left text-caption font-semibold uppercase tracking-wide text-label-2">
                    {g.title}
                  </th>
                </tr>
                {g.lines.map((line) => (
                  <tr key={g.title + line.label}>
                    <th scope="row" className={cn('border-t border-separator px-2 py-1.5 text-left font-normal text-label-2', line.strong && 'font-semibold text-label')}>
                      {line.label}
                    </th>
                    {rows.map((x) => (
                      <td key={x.o.id} className={cn('num whitespace-nowrap border-t border-separator px-2 py-1.5 text-right', line.strong && 'font-semibold', tint(x.o))}>
                        {line.get(x)}
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        <div className="flex gap-4 px-2 pt-2 text-caption text-label-2">
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-accent" aria-hidden />
            Hardware GP
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-positive" aria-hidden />
            Service GP
          </span>
        </div>
      </div>
    </div>
  );
}

function Gp({ v, mg }: { v: number; mg: number | null }) {
  return (
    <>
      {formatRand(v)} <span className="inline-block w-12 text-caption font-normal text-label-2">{pct(mg)}</span>
    </>
  );
}

function CostsPanel({ m, editable, setCost, setServiceFee }: { m: OptionsModel; editable: boolean; setCost: (k: keyof OptionsModel['costs'], v: number) => void; setServiceFee: (n: number) => void }) {
  return (
    <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:px-5">
      <h3 className="text-headline font-semibold">Costs, shared by all three</h3>
      {m.costNote ? <p className="text-footnote text-label-2">{m.costNote}</p> : null}
      <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-5">
        <NumberField label="Hardware per unit" prefix="R" value={m.costs.hardwareUnit} onChange={(n) => setCost('hardwareUnit', n)} disabled={!editable} hint="Landed: parts, assembly, duty" />
        <NumberField label="Development, whole deal" prefix="R" decimals={0} value={m.costs.developmentTotal} onChange={(n) => setCost('developmentTotal', n)} disabled={!editable} hint={`${formatRand(m.costs.developmentTotal / m.units)} per unit`} />
        <NumberField label="Cost to serve a month" prefix="R" value={m.costs.serveMonthly} onChange={(n) => setCost('serveMonthly', n)} disabled={!editable} hint="SIM, data, network, cloud, support" />
        <NumberField label="Cost of capital" suffix="% a year" value={m.costs.capitalPct} max={50} onChange={(n) => setCost('capitalPct', n)} disabled={!editable} hint="On hardware we fund (lease)" />
        <NumberField label="Service fee a month" prefix="R" value={m.serviceFee} onChange={setServiceFee} disabled={!editable} hint={`Lease and sale. At ${m.targetGpPct}%: ${formatRand(targetServiceFee(m))}`} />
      </div>
      <p className="mt-3 text-caption text-label-2">No installation. Annual escalation on the monthly fees is not modelled.</p>
    </div>
  );
}
