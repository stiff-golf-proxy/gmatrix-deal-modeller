'use client';

import { Calculator, ChevronDown, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { formatMonths, formatNumber, formatPercent, formatRand } from '@/lib/format';
import { cn } from '@/components/ui/cn';
import { isDefaultTiming, lineFromProduct, type CatalogueProduct, type LineDraft, type RolloutTimingDraft, type ScenarioDraft, type ServiceDraft } from '@/lib/deals/scenario';
import { compareRollout, newCustomLine, newKey, newService, rolloutPreset, hasSubscription, rolloutTimeline, solveSubscriptionRate, stagedItems, type SolveTarget } from '@/lib/deals/worksheet';
import { AddButton, Check, CostInput, driverOptions, Field, inputCls, LineFigures, PriceInput, QtyInput, RemoveButton, Section, selectCls } from './controls';

type Update = (patch: Partial<ScenarioDraft> | ((d: ScenarioDraft) => Partial<ScenarioDraft>)) => void;

// ───────────── Sizing ─────────────

export function SizingSection({ d, update, flash }: { d: ScenarioDraft; update: Update; flash?: boolean }) {
  const drivers = d.worksheet.drivers;
  const set = (i: number, patch: Partial<(typeof drivers)[number]>) => update((s) => ({ worksheet: { ...s.worksheet, drivers: s.worksheet.drivers.map((x, j) => (j === i ? { ...x, ...patch } : x)) } }));
  const add = () => update((s) => ({ worksheet: { ...s.worksheet, drivers: [...s.worksheet.drivers, { key: newKey(), label: s.worksheet.drivers.length ? 'Sites' : 'Units', value: 0 }] } }));
  const remove = (i: number) => update((s) => ({ worksheet: { ...s.worksheet, drivers: s.worksheet.drivers.filter((_, j) => j !== i) } }));
  return (
    <Section
      flash={flash}
      title="Sizing"
      footer={drivers.length ? 'Line and service quantities can follow these — e.g. 2 repeaters per garage, one tag per cylinder. The first one is used for per-unit prices.' : undefined}
    >
      {drivers.length === 0 ? (
        <div className="px-4 py-3.5">
          <p className="text-subhead text-label-2">Size the deal by what the customer counts — cylinders, sites, vehicles, plants. Quantities then follow when the footprint changes, and you can price volume bands.</p>
        </div>
      ) : (
        <div className="grid gap-3 px-4 py-3.5 sm:grid-cols-2">
          {drivers.map((x, i) => (
            <div key={x.key} className="flex items-end gap-2">
              <Field label={i === 0 ? 'What the customer counts' : `Count ${i + 1}`} className="flex-1">
                {(id) => <input id={id} value={x.label} maxLength={40} onChange={(e) => set(i, { label: e.target.value })} className={inputCls} />}
              </Field>
              <NumberField label={`Number of ${x.label || 'units'}`} hideLabel integer max={10_000_000} value={x.value} onChange={(value) => set(i, { value })} className="w-32" />
              <RemoveButton label={`Remove ${x.label}`} onClick={() => remove(i)} />
            </div>
          ))}
        </div>
      )}
      {drivers.length < 12 ? <AddButton onClick={add}>Add a sizing count</AddButton> : null}
    </Section>
  );
}

// ───────────── Pricing basis ─────────────

export function PricingBasisSection({ d, update, flash }: { d: ScenarioDraft; update: Update; flash?: boolean }) {
  const w = d.worksheet;
  const setW = (patch: Partial<typeof w>) => update((s) => ({ worksheet: { ...s.worksheet, ...patch } }));
  return (
    <Section flash={flash} title="Pricing basis" footer="Dollar costs convert at the FX rate; the landed factor (freight, duty, clearing) applies to hardware ticked “landed”. Lines priced from margin use cost ÷ (1 − margin), rounded.">
      <div className="grid grid-cols-2 gap-3 px-4 py-3.5 sm:grid-cols-4">
        <NumberField label="FX rate" prefix="R" suffix="/ $" decimals={4} min={0.01} max={1000} value={w.fxRate} onChange={(fxRate) => setW({ fxRate })} />
        <NumberField label="Landed factor" prefix="×" decimals={4} min={1} max={5} value={w.landedFactor} onChange={(landedFactor) => setW({ landedFactor: landedFactor || 1 })} hint={w.landedFactor > 1 ? `+${formatNumber((w.landedFactor - 1) * 100, 1)}%` : 'None'} />
        <NumberField label="Target margin" suffix="%" max={95} value={w.targetMarginPct} onChange={(targetMarginPct) => setW({ targetMarginPct })} hint="On selling price" />
        <NumberField label="Round prices to" prefix="R" max={10_000} value={w.roundTo} onChange={(roundTo) => setW({ roundTo })} hint={w.roundTo ? `Nearest R ${w.roundTo}` : 'To the cent'} />
      </div>
    </Section>
  );
}

// ───────────── Hardware lines ─────────────

export function HardwareSection({ d, update, catalogue, editable, flash }: { d: ScenarioDraft; update: Update; catalogue: CatalogueProduct[]; editable: boolean; flash?: boolean }) {
  const svc = d.saleServiceFees;
  const setLine = (i: number, patch: Partial<LineDraft>) => update((s) => ({ lines: s.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const removeLine = (i: number) => update((s) => ({ lines: s.lines.filter((_, j) => j !== i) }));
  const addLine = (v: string) => {
    if (v === '__custom') return update((s) => ({ lines: [...s.lines, newCustomLine(s)] }));
    const p = catalogue.find((x) => x.id === v);
    if (p) update((s) => ({ lines: [...s.lines, { ...lineFromProduct(p, 1, s.type), key: newKey() }] }));
  };
  const opts = driverOptions(d);
  const footer = d.type === 'SALE' ? (svc ? 'Price is per unit, once off. The reseller also pays the service fee per unit every month.' : 'Price is per unit, once off.') : d.type === 'RENTAL' ? 'On a rental the customer pays the monthly fee (or the subscription below), not the price. The price is kept for the capital-route comparison.' : 'Price is paid on the schedule below; the monthly fee is the ongoing service.';
  return (
    <Section flash={flash} title="Hardware" footer={footer}>
      {d.lines.map((l, i) => {
        const cat = catalogue.find((p) => p.id === l.productId);
        const costChanged = cat && l.cost?.currency !== 'USD' && Math.abs(cat.unitCost - l.unitCost) > 0.004;
        const showFee = d.type !== 'SALE' || svc;
        return (
          <div key={l.key ?? i} className="space-y-3 px-4 py-3.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                {l.productId ? (
                  <>
                    <div className="truncate text-body font-medium">{l.description}</div>
                    <div className="text-footnote text-label-2">{cat?.sku ?? 'Catalogue product'}</div>
                  </>
                ) : (
                  <Field label="Device">{(id) => <input id={id} value={l.description} maxLength={160} onChange={(e) => setLine(i, { description: e.target.value })} className={inputCls} />}</Field>
                )}
              </div>
              <RemoveButton label={`Remove ${l.description}`} onClick={() => removeLine(i)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <QtyInput label="Quantity" rule={l.qty?.mode === 'LINES' ? undefined : l.qty} quantity={l.quantity} options={opts} onChange={(p) => setLine(i, { qty: p.qty, ...(p.quantity !== undefined ? { quantity: p.quantity } : {}) })} />
              <div className="min-w-0">
                <CostInput label="Unit cost" src={l.cost} unitCost={l.unitCost} fx={d.worksheet.fxRate} landedFactor={d.worksheet.landedFactor} showLanded onChange={(p) => setLine(i, { cost: p.cost, ...(p.unitCost !== undefined ? { unitCost: p.unitCost } : {}) })} />
                {costChanged ? <p className="mt-1 px-1 text-footnote text-label-2">Catalogue {formatRand(cat.unitCost, 2)}</p> : null}
              </div>
              <PriceInput label={d.type === 'SALE' ? 'Sale price' : 'Hardware price'} rule={l.price} price={l.unitSalePrice} target={d.worksheet.targetMarginPct} onChange={(p) => setLine(i, { price: p.price, ...(p.unitPrice !== undefined ? { unitSalePrice: p.unitPrice } : {}) })} />
              {showFee ? <NumberField label={d.type === 'RENTAL' ? 'Monthly fee per unit' : 'Service fee per unit / month'} prefix="R" value={l.monthlyFee} onChange={(monthlyFee) => setLine(i, { monthlyFee })} /> : null}
            </div>
            <LineFigures quantity={l.quantity} unitCost={l.unitCost} unitPrice={d.type === 'RENTAL' ? null : l.unitSalePrice} />
          </div>
        );
      })}
      {editable ? (
        <div className="flex items-center gap-2 px-4 py-2">
          <Plus className="size-4 shrink-0 text-accent" aria-hidden />
          <label className="sr-only" htmlFor="add-product">
            Add hardware
          </label>
          <select
            id="add-product"
            value=""
            onChange={(e) => {
              addLine(e.target.value);
              e.target.value = '';
            }}
            className="min-h-11 flex-1 bg-transparent text-body text-accent focus:outline-none"
          >
            <option value="">Add hardware</option>
            <option value="__custom">Custom device (not in the catalogue)…</option>
            {catalogue.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </Section>
  );
}

// ───────────── Services ─────────────

const KIND_OPTIONS = [
  { value: 'ONCE_OFF', label: 'Once off' },
  { value: 'RECURRING:YEAR', label: 'Every year' },
  { value: 'RECURRING:MONTH', label: 'Every month' },
] as const;

export function ServicesSection({ d, update, flash }: { d: ScenarioDraft; update: Update; flash?: boolean }) {
  const set = (i: number, patch: Partial<ServiceDraft>) => update((s) => ({ services: s.services.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const opts = [
    { value: 'ALL', label: `Per device — all hardware (${formatNumber(d.lines.reduce((s, l) => s + l.quantity, 0))})` },
    ...d.lines.filter((l) => l.key).map((l) => ({ value: `L:${l.key}`, label: `Per ${l.description} (${formatNumber(l.quantity)})` })),
    ...driverOptions(d),
  ];
  const rental = d.type === 'RENTAL';
  return (
    <Section
      flash={flash}
      title="Services"
      footer={rental ? 'On a rental the services are included in the monthly fee: their costs count, their prices are not billed.' : 'Once-off services bill with the hardware. Recurring services bill yearly in advance or monthly, and escalate with the annual increase.'}
    >
      {d.services.length === 0 ? <p className="px-4 py-3.5 text-subhead text-label-2">Commissioning, installation, platform licences, connectivity — anything with its own cost and price. Quantities can follow the hardware (one per device) or a sizing count.</p> : null}
      {d.services.map((s, i) => {
        const per = s.kind === 'RECURRING' ? (s.period === 'YEAR' ? ' / yr' : ' / mo') : '';
        return (
          <div key={s.key} className={s.tbc ? 'space-y-3 bg-surface-2/50 px-4 py-3.5' : 'space-y-3 px-4 py-3.5'}>
            <div className="flex items-end gap-2">
              <Field label="Service" className="flex-1">
                {(id) => <input id={id} value={s.description} maxLength={160} onChange={(e) => set(i, { description: e.target.value })} className={inputCls} />}
              </Field>
              <Field label="Charged" className="w-36">
                {(id) => (
                  <select id={id} className={selectCls} value={s.kind === 'ONCE_OFF' ? 'ONCE_OFF' : `RECURRING:${s.period}`} onChange={(e) => (e.target.value === 'ONCE_OFF' ? set(i, { kind: 'ONCE_OFF' }) : set(i, { kind: 'RECURRING', period: e.target.value.split(':')[1] as ServiceDraft['period'] }))}>
                    {KIND_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <RemoveButton label={`Remove ${s.description}`} onClick={() => update((x) => ({ services: x.services.filter((_, j) => j !== i) }))} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <QtyInput label="Quantity" rule={s.qty} quantity={s.quantity} options={opts} onChange={(p) => set(i, { qty: p.qty, ...(p.quantity !== undefined ? { quantity: p.quantity } : {}) })} />
              <CostInput label={`Unit cost${per}`} src={s.cost} unitCost={s.unitCost} fx={d.worksheet.fxRate} landedFactor={d.worksheet.landedFactor} showLanded={false} onChange={(p) => set(i, { cost: p.cost, ...(p.unitCost !== undefined ? { unitCost: p.unitCost } : {}) })} />
              {!rental ? <PriceInput label={`Unit price${per}`} rule={s.price} price={s.unitPrice} target={d.worksheet.targetMarginPct} onChange={(p) => set(i, { price: p.price, ...(p.unitPrice !== undefined ? { unitPrice: p.unitPrice } : {}) })} /> : null}
              <Check label="Quoted later" hint="Listed as “quoted on survey” and left out of every figure" checked={s.tbc} onChange={(tbc) => set(i, { tbc })} />
            </div>
            {s.tbc ? <p className="text-footnote text-label-2">Not in the figures until it is priced.</p> : <LineFigures quantity={s.quantity} unitCost={s.unitCost} unitPrice={rental ? null : s.unitPrice} suffix={per} />}
          </div>
        );
      })}
      <div className="flex flex-wrap">
        <AddButton onClick={() => update((x) => ({ services: [...x.services, newService('ONCE_OFF', x)] }))}>Once-off service</AddButton>
        <AddButton onClick={() => update((x) => ({ services: [...x.services, newService('RECURRING', x)] }))}>Recurring service</AddButton>
      </div>
    </Section>
  );
}

// ───────────── Subscription (rental) ─────────────

export function SubscriptionSection({ d, update, flash }: { d: ScenarioDraft; update: Update; flash?: boolean }) {
  const s = d.subscription;
  const set = (patch: Partial<typeof s>) => update((x) => ({ subscription: { ...x.subscription, ...patch } }));
  const [target, setTarget] = useState<SolveTarget>({ kind: 'MARGIN', pct: d.worksheet.targetMarginPct || 40 });
  const [note, setNote] = useState<string | null>(null);
  const opts = [{ value: 'ALL', label: `Per device (${formatNumber(d.lines.reduce((t, l) => t + l.quantity, 0))})` }, ...driverOptions(d)];
  const monthly = s.quantity * s.monthlyRate;
  return (
    <Section flash={flash} title="Subscription" footer="One all-in fee per counted unit — e.g. per cylinder per month — covering hardware, services and support. It is added to any per-line monthly fees.">
      <div className="px-4 py-1">
        <Check label="Charge a subscription fee" checked={s.enabled} onChange={(enabled) => set({ enabled, ...(enabled && s.qty.mode === 'FIXED' && s.quantity === 0 && d.worksheet.drivers[0] ? { qty: { mode: 'DRIVER', driver: d.worksheet.drivers[0].key, per: 1 }, label: `Per ${d.worksheet.drivers[0].label.toLowerCase().replace(/s$/, '')}` } : {}) })} />
      </div>
      {s.enabled ? (
        <>
          <div className="grid gap-3 px-4 py-3.5 sm:grid-cols-2">
            <Field label="Shown as">{(id) => <input id={id} value={s.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} className={inputCls} />}</Field>
            <NumberField label="Rate per unit / month" prefix="R" value={s.monthlyRate} onChange={(monthlyRate) => set({ monthlyRate })} />
            <div className="sm:col-span-2">
              <QtyInput label="Charged on" rule={s.qty} quantity={s.quantity} options={opts} onChange={(p) => set({ qty: p.qty, ...(p.quantity !== undefined ? { quantity: p.quantity } : {}) })} />
            </div>
            <p className="num text-footnote text-label-2 sm:col-span-2">
              {formatRand(monthly)} a month · {formatRand(monthly * d.termMonths)} over {d.termMonths} months before escalation
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2 px-4 py-3.5">
            <Field label="Find the rate for" className="w-40">
              {(id) => (
                <select id={id} className={selectCls} value={target.kind} onChange={(e) => setTarget({ ...target, kind: e.target.value as SolveTarget['kind'] })}>
                  <option value="MARGIN">Gross margin</option>
                  <option value="IRR">IRR</option>
                </select>
              )}
            </Field>
            <NumberField label="Target" hideLabel suffix="%" max={500} value={target.pct} onChange={(pct) => setTarget({ ...target, pct })} className="w-28" />
            <Button
              variant="secondary"
              onClick={() => {
                const rate = solveSubscriptionRate(d, target);
                if (rate === null) return setNote('No rate gets there — check the quantity and costs.');
                set({ monthlyRate: rate });
                setNote(`Set to ${formatRand(rate, 2)} — the lowest rate that reaches ${target.pct}% ${target.kind === 'MARGIN' ? 'gross margin' : 'IRR'}.`);
              }}
            >
              <Calculator className="size-4" aria-hidden /> Find rate
            </Button>
            {note ? <p className="w-full px-1 text-footnote text-label-2">{note}</p> : null}
          </div>
        </>
      ) : null}
    </Section>
  );
}

// ───────────── Phased rollout ─────────────

export function RolloutSection({ d, update, flash }: { d: ScenarioDraft; update: Update; flash?: boolean }) {
  const r = d.rollout;
  const set = (patch: Partial<typeof r>) => update((x) => ({ rollout: { ...x.rollout, ...patch } }));
  const setWave = (i: number, patch: Partial<(typeof r.waves)[number]>) => set({ waves: r.waves.map((w, j) => (j === i ? { ...w, ...patch } : w)) });
  const [even, setEven] = useState({ waves: 4, months: 12 });
  const total = r.waves.reduce((t, w) => t + w.pct, 0);
  const timeline = rolloutTimeline(d);
  const staged = stagedItems(d);
  const cmp = compareRollout(d);
  const span = Math.max(1, ...timeline.map((w) => w.liveMonth), ...staged.map((x) => x.liveMonth)) + 2;
  const bars = [
    ...staged.map((x) => ({ key: x.key, label: x.label, staged: true, orderMonth: x.orderMonth, liveMonth: x.liveMonth, note: timingNote(x.timing) })),
    ...timeline.map((w, i) => ({ key: `wave-${i}`, label: w.label, staged: false, orderMonth: w.orderMonth, liveMonth: w.liveMonth, note: `${formatNumber(w.devices)} devices` })),
  ].sort((a, b) => a.orderMonth - b.orderMonth || Number(b.staged) - Number(a.staged));
  return (
    <Section
      flash={flash}
      title="Rollout"
      footer="Each wave is a share of every quantity unless a line has its own timing. Hardware is bought and invoiced from the month it is ordered; commissioning, recurring charges and the subscription start at go-live and run the full term from there."
    >
      <div className="px-4 py-1">
        <Check label="Deploy in phases" hint="Pilot first, then regional waves — instead of everything on day one" checked={r.enabled} onChange={(enabled) => set({ enabled, ...(enabled && !r.waves.length ? { waves: rolloutPreset('PILOT_WAVES') } : {}) })} />
      </div>
      {r.enabled ? (
        <>
          <div className="flex flex-wrap items-end gap-3 px-4 py-3.5">
            <NumberField label="Go-live after order" integer max={24} suffix="mo" value={r.activationLagMonths} onChange={(activationLagMonths) => set({ activationLagMonths })} className="w-36" hint="Lead time, delivery and install" />
            <div className="flex flex-wrap items-end gap-2">
              <Button variant="secondary" onClick={() => set({ waves: rolloutPreset('PILOT_WAVES') })}>
                Pilot + 3 waves
              </Button>
              <NumberField label="Waves" integer min={1} max={24} value={even.waves} onChange={(waves) => setEven({ ...even, waves })} className="w-20" />
              <NumberField label="Over" integer max={120} suffix="mo" value={even.months} onChange={(months) => setEven({ ...even, months })} className="w-24" />
              <Button variant="secondary" onClick={() => set({ waves: rolloutPreset('EVEN', even) })}>
                Spread evenly
              </Button>
            </div>
          </div>
          <div className="space-y-2 px-4 py-3.5">
            {r.waves.map((w, i) => (
              <div key={i} className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
                <Field label={i === 0 ? 'Wave' : `Wave ${i + 1}`} className="w-full min-w-0 sm:w-auto sm:flex-1">
                  {(id) => <input id={id} value={w.label} maxLength={40} placeholder={`Wave ${i + 1}`} onChange={(e) => setWave(i, { label: e.target.value })} className={inputCls} />}
                </Field>
                <NumberField label="Ordered" integer max={120} suffix="mo" value={w.month} onChange={(month) => setWave(i, { month })} className="min-w-0 flex-1 sm:w-28 sm:flex-none" />
                <NumberField label="Share" suffix="%" max={100} value={w.pct} onChange={(pct) => setWave(i, { pct })} className="min-w-0 flex-1 sm:w-28 sm:flex-none" />
                <RemoveButton label={`Remove ${w.label || `wave ${i + 1}`}`} onClick={() => set({ waves: r.waves.filter((_, j) => j !== i) })} />
              </div>
            ))}
            <div className="flex items-center justify-between">
              {r.waves.length < 24 ? (
                <button type="button" onClick={() => set({ waves: [...r.waves, { label: `Wave ${r.waves.length + 1}`, month: (r.waves.at(-1)?.month ?? 0) + 3, pct: Math.max(0, Math.round((100 - total) * 100) / 100) }] })} className="flex min-h-11 items-center gap-2 text-body text-accent">
                  <Plus className="size-4" aria-hidden /> Add wave
                </button>
              ) : (
                <span />
              )}
              {r.waves.length ? <span className={cn('num text-footnote', Math.abs(total - 100) > 0.01 ? 'font-medium text-negative' : 'text-label-2')}>Total {formatNumber(total, total % 1 ? 2 : 0)}%</span> : null}
            </div>
          </div>
          <LineTimingEditor d={d} update={update} />
          {timeline.length ? (
            <div className="space-y-2 px-4 py-3.5">
              <div className="text-footnote font-medium text-label-2">Timeline</div>
              <ol className="space-y-1.5" aria-label="Rollout timeline">
                {bars.map((w) => (
                  <li key={w.key} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-3 text-footnote sm:grid-cols-[minmax(0,8rem)_minmax(0,1fr)_minmax(0,11rem)]">
                    <span className={cn('truncate', w.staged ? 'text-label-2' : 'font-medium text-label')} title={w.label}>
                      {w.label}
                    </span>
                    <span className="relative h-5 rounded-full bg-surface-2" aria-hidden>
                      <span className="absolute inset-y-1 rounded-full bg-[var(--series-hardware)] opacity-70" style={{ left: `${(w.orderMonth / span) * 100}%`, width: `${(Math.max(0.4, w.liveMonth - w.orderMonth) / span) * 100}%` }} />
                      <span className="absolute inset-y-1 right-0 rounded-r-full bg-[var(--series-annuity)] opacity-80" style={{ left: `${(w.liveMonth / span) * 100}%` }} />
                    </span>
                    <span className="num col-span-2 text-label-2 sm:col-span-1 sm:text-right">
                      m{w.orderMonth} → live m{w.liveMonth} · {w.note}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="flex flex-wrap gap-x-4 text-footnote text-label-2">
                <span>
                  <span className="mr-1 inline-block size-2 rounded-full bg-[var(--series-hardware)]" aria-hidden />
                  Ordered, being deployed
                </span>
                <span>
                  <span className="mr-1 inline-block size-2 rounded-full bg-[var(--series-annuity)]" aria-hidden />
                  Live and billing
                </span>
              </p>
            </div>
          ) : null}
          {cmp ? (
            <div className="overflow-x-auto px-4 py-3.5">
              <table className="w-full text-subhead">
                <caption className="mb-1 text-left text-footnote font-medium text-label-2">Phased vs all at once</caption>
                <thead>
                  <tr className="text-footnote text-label-2">
                    <th scope="col" className="py-1.5 text-left font-medium" />
                    <th scope="col" className="py-1.5 text-right font-medium">
                      Phased
                    </th>
                    <th scope="col" className="py-1.5 text-right font-medium">
                      All at once
                    </th>
                  </tr>
                </thead>
                <tbody className="num">
                  {(
                    [
                      ['Peak cash need', formatRand(cmp.phased.peakCashRequirement), formatRand(cmp.allAtOnce.peakCashRequirement)],
                      ['Peak cash month', cmp.phased.peakCashMonth === null ? '—' : `m${cmp.phased.peakCashMonth}`, cmp.allAtOnce.peakCashMonth === null ? '—' : `m${cmp.allAtOnce.peakCashMonth}`],
                      ['NPV', formatRand(cmp.phased.npv), formatRand(cmp.allAtOnce.npv)],
                      ['Payback', formatMonths(cmp.phased.paybackMonth), formatMonths(cmp.allAtOnce.paybackMonth)],
                      ['IRR', formatPercent(cmp.phased.irr, 0), formatPercent(cmp.allAtOnce.irr, 0)],
                      ['Last billing month', `m${cmp.phased.horizonMonths}`, `m${cmp.allAtOnce.horizonMonths}`],
                    ] as const
                  ).map(([label, a, b]) => (
                    <tr key={label} className="border-t border-separator">
                      <th scope="row" className="py-1.5 text-left font-normal text-label-2">
                        {label}
                      </th>
                      <td className="py-1.5 text-right font-medium">{a}</td>
                      <td className="py-1.5 pl-3 text-right">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}
    </Section>
  );
}

type Timed = { description: string; quantity: number; timing?: RolloutTimingDraft };

/** Per-line timing: infrastructure (gateways, relays, their backhaul) can go in ahead of the device waves. */
function LineTimingEditor({ d, update }: { d: ScenarioDraft; update: Update }) {
  type Kind = 'line' | 'service' | 'subscription';
  const items: { id: string; kind: Kind; index: number; item: Timed }[] = [
    ...(hasSubscription(d) ? [{ id: 'subscription', kind: 'subscription' as const, index: 0, item: { description: `Subscription · ${d.subscription.label}`, quantity: d.subscription.quantity, timing: d.subscription.timing } }] : []),
    ...d.lines.map((l, index) => ({ id: l.key ?? `line-${index}`, kind: 'line' as const, index, item: l })),
    ...d.services.map((sv, index) => ({ id: sv.key, kind: 'service' as const, index, item: sv as Timed, tbc: sv.tbc })).filter((x) => !x.tbc),
  ].filter((x) => x.item.description.trim());
  if (!items.length) return null;
  const custom = items.filter((x) => x.item.timing).length;
  const setTiming = (kind: Kind, index: number, t: RolloutTimingDraft) => {
    const timing = isDefaultTiming(t) ? undefined : t;
    update((x) =>
      kind === 'subscription'
        ? { subscription: { ...x.subscription, timing } }
        : kind === 'line'
          ? { lines: x.lines.map((l, j) => (j === index ? { ...l, timing } : l)) }
          : { services: x.services.map((sv, j) => (j === index ? { ...sv, timing } : sv)) },
    );
  };
  return (
    <details className="group px-4 py-3.5" open={custom > 0 || undefined}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-body text-label">
        <span>
          Line timing
          <span className="block text-footnote text-label-2">{custom ? `${custom} on their own timing — the rest follow the waves` : 'Every line follows the waves. Put gateways and relays in ahead of the devices here.'}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-label-2 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-1 divide-y divide-separator">
        {items.map(({ id, kind, index, item }) => {
          const t: RolloutTimingDraft = item.timing ?? { mode: 'WAVES', leadMonths: 0 };
          const dealLag = d.rollout.activationLagMonths;
          return (
            <div key={`${kind}-${id}`} className="flex flex-wrap items-end gap-2 py-3 sm:flex-nowrap">
              <div className="w-full min-w-0 sm:w-auto sm:flex-1 sm:pb-2.5">
                <div className="truncate text-body text-label" title={item.description}>
                  {item.description}
                </div>
                <div className="text-footnote text-label-2">
                  {kind === 'line' ? 'Hardware' : kind === 'service' ? 'Service' : 'Billed units'} · {formatNumber(item.quantity)}
                </div>
              </div>
              <Field label="Rolls out" className="w-full min-w-0 sm:w-52 sm:flex-none">
                {(fid) => (
                  <select id={fid} className={selectCls} value={t.mode} onChange={(e) => setTiming(kind, index, { ...t, mode: e.target.value as RolloutTimingDraft['mode'] })}>
                    <option value="WAVES">With each wave</option>
                    <option value="FIRST">All with the first wave</option>
                  </select>
                )}
              </Field>
              <NumberField label="Months ahead" integer min={-24} max={24} suffix="mo" value={t.leadMonths} onChange={(leadMonths) => setTiming(kind, index, { ...t, leadMonths })} className="min-w-0 flex-1 sm:w-28 sm:flex-none" />
              <NumberField
                label="Go-live lag"
                integer
                max={24}
                suffix="mo"
                value={t.lagMonths ?? dealLag}
                onChange={(v) => setTiming(kind, index, { ...t, lagMonths: v === dealLag ? undefined : v })}
                className={cn('min-w-0 flex-1 sm:w-28 sm:flex-none', t.lagMonths === undefined && '[&_input]:text-label-2')}
              />
            </div>
          );
        })}
        <p className="pt-3 text-footnote text-label-2">Months ahead moves the line’s orders earlier than the waves (negative = later). Go-live lag is the time from ordering to live for that line — greyed while it uses the rollout’s {d.rollout.activationLagMonths} months. Recurring charges on a line start when it goes live.</p>
      </div>
    </details>
  );
}

/** How a staged line sits against the waves, for the timeline. */
function timingNote(t: RolloutTimingDraft): string {
  const when = t.mode === 'FIRST' ? 'all at once' : t.leadMonths > 0 ? `${t.leadMonths} mo ahead of each wave` : t.leadMonths < 0 ? `${-t.leadMonths} mo after each wave` : 'with each wave';
  return t.lagMonths === undefined ? when : `${when}, live after ${t.lagMonths} mo`;
}
