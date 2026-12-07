'use client';

import { ArrowDownRight, ArrowUpRight, BookmarkPlus, Check, Minus, Plus, RotateCcw, Shuffle, SlidersHorizontal, Truck, Wallet, X, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Slider } from '@/components/ui/Slider';
import { cn } from '@/components/ui/cn';
import { formatNumber, formatPercent, formatRand, formatRandCompact } from '@/lib/format';
import type { ProgrammeInput, ProgrammeResult, Stream } from '@/lib/programme';
import { STREAM_TYPE_LABEL } from '@/lib/programme/labels';
import { currentRentalShare, describeChanges, isUnchanged, NO_CHANGE, supplyShape, type Supply, type WhatIf } from '@/lib/programme/whatif';
import { CashChart } from './charts';

const TERMS = [12, 24, 36, 48, 60];
const VOLUME_STEPS = [50, 75, 100, 125, 150, 200];
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`;

/**
 * Deal shaper: restructure an opportunity live. Controls on the left (structure, size and timing,
 * streams), the outcome on the right (headline figures against the model, the cash curve before and
 * after, and every change as a chip you can undo). Nothing is saved until "Save as a case" or
 * "Make this the model".
 */
export function WhatIfPanel({
  programme,
  adjusted,
  before,
  after,
  value,
  onChange,
  onClose,
  onSaveCase,
  onApply,
  canSave,
}: {
  programme: ProgrammeInput;
  adjusted: ProgrammeInput;
  before: ProgrammeResult;
  after: ProgrammeResult | null;
  value: WhatIf;
  onChange: (w: WhatIf) => void;
  onClose: () => void;
  onSaveCase: (label: string) => void;
  onApply: () => void;
  canSave: boolean;
}) {
  const set = (patch: Partial<WhatIf>) => onChange({ ...value, ...patch });
  const shape = supplyShape(programme);
  const unit = programme.rollout.unitLabel;
  const changes = describeChanges(programme, value);
  const unchanged = isUnchanged(value);

  return (
    <Card className="overflow-hidden p-0">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-separator px-5 py-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-title-3 font-semibold">
            <SlidersHorizontal className="size-5 text-accent" aria-hidden /> Shape the deal
          </h2>
          <p className="text-footnote text-label-2">Change how it’s structured and see the result straight away. Nothing is saved until you keep it.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="plain" onClick={() => onChange(NO_CHANGE)} disabled={unchanged}>
            <RotateCcw className="size-4" aria-hidden /> Start over
          </Button>
          <Button variant="secondary" onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Controls */}
        <div className="space-y-8 p-5 lg:border-r lg:border-separator">
          {shape !== 'NONE' ? <StructureSection programme={programme} adjusted={adjusted} after={after} value={value} set={set} unit={unit} /> : null}
          <SizeSection programme={programme} before={before} value={value} set={set} unit={unit} />
          <StreamsSection programme={programme} before={before} after={after} value={value} set={set} />
        </div>

        {/* Outcome */}
        <div className="bg-surface-2/40 p-5">
          <div className="space-y-5 lg:sticky lg:top-4">
            <Outcome before={before} after={after} />
            <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
              <h3 className="mb-1 text-subhead font-semibold">Cash over time</h3>
              <CashChart
                height={220}
                lines={[
                  { id: 'model', name: 'As modelled', colour: 'var(--label-3)', values: before.cumulative, dashed: true },
                  ...(after ? [{ id: 'shaped', name: 'With your changes', colour: 'var(--accent)', values: after.cumulative, emphasis: true }] : []),
                ]}
              />
            </div>
            <div className="space-y-2">
              <h3 className="text-subhead font-semibold">Your changes</h3>
              {changes.length ? (
                <ul className="flex flex-wrap gap-2">
                  {changes.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => onChange(c.undo(value))} className="group inline-flex min-h-9 items-center gap-1.5 rounded-full bg-accent-soft py-1 pl-3 pr-2 text-footnote font-semibold text-accent hover:bg-accent hover:text-accent-text" aria-label={`Undo: ${c.label}`}>
                        {c.label}
                        <X className="size-3.5 opacity-60 group-hover:opacity-100" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-footnote text-label-2">None yet. Pick a different structure, size or price on the left.</p>
              )}
            </div>
            {canSave ? <KeepBar disabled={unchanged || !after} onSaveCase={onSaveCase} onApply={onApply} /> : null}
          </div>
        </div>
      </div>
    </Card>
  );
}

// ───────────── Structure ─────────────

function StructureSection({ programme, adjusted, after, value, set, unit }: { programme: ProgrammeInput; adjusted: ProgrammeInput; after: ProgrammeResult | null; value: WhatIf; set: (p: Partial<WhatIf>) => void; unit: string }) {
  const modelShare = currentRentalShare(programme);
  const effective: Exclude<Supply, 'AS_MODELLED'> = value.supply === 'AS_MODELLED' ? (modelShare === 0 ? 'SALE' : modelShare === 100 ? 'RENTAL' : 'MIX') : value.supply;
  const choose = (s: Exclude<Supply, 'AS_MODELLED'>) => {
    const modelled = (s === 'SALE' && modelShare === 0) || (s === 'RENTAL' && modelShare === 100);
    set({ supply: modelled ? 'AS_MODELLED' : s, rentalSharePct: s === 'MIX' ? (value.supply === 'MIX' ? value.rentalSharePct : modelShare > 0 && modelShare < 100 ? modelShare : 50) : value.rentalSharePct });
  };
  const renting = adjusted.streams.filter((s): s is Extract<Stream, { type: 'UNIT_RENTAL' }> => s.type === 'UNIT_RENTAL' && s.enabled && s.sharePct > 0);
  const tiles: { key: Exclude<Supply, 'AS_MODELLED'>; title: string; text: string; icon: LucideIcon }[] = [
    { key: 'SALE', title: 'Sell', text: 'Customer pays for the kit up front', icon: Wallet },
    { key: 'RENTAL', title: 'Rent', text: 'Monthly rent; G-Matrix funds the kit', icon: Truck },
    { key: 'MIX', title: 'Mix', text: 'Some bought, some rented', icon: Shuffle },
  ];
  return (
    <Section n={1} title="Structure" hint={`How the ${unit} are paid for`}>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="How the kit is paid for">
        {tiles.map((t) => {
          const on = effective === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => choose(t.key)}
              className={cn('flex flex-col items-start gap-1 rounded-[var(--radius-control)] border p-3 text-left transition-colors', on ? 'border-accent bg-accent-soft' : 'border-separator bg-surface hover:border-separator-strong')}
            >
              <t.icon className={cn('size-5', on ? 'text-accent' : 'text-label-2')} aria-hidden />
              <span className={cn('text-body font-semibold', on ? 'text-accent' : 'text-label')}>{t.title}</span>
              <span className="text-caption leading-snug text-label-2">{t.text}</span>
            </button>
          );
        })}
      </div>

      {effective === 'MIX' ? <SplitBar value={value.supply === 'MIX' ? value.rentalSharePct : modelShare} onChange={(v) => set({ supply: 'MIX', rentalSharePct: v })} /> : null}

      {renting.length ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="block text-footnote font-medium text-label-2">Rental term</span>
            <div className="grid grid-cols-5 gap-1 rounded-[var(--radius-control)] bg-surface-2 p-1" role="radiogroup" aria-label="Rental term">
              {TERMS.map((t) => {
                const current = value.rentalTermMonths ?? renting[0]!.termMonths;
                const on = current === t;
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set({ rentalTermMonths: programme.streams.some((s) => s.type === 'UNIT_RENTAL' && s.termMonths === t) && value.rentalTermMonths === null ? null : t })}
                    className={cn('min-h-10 rounded-[calc(var(--radius-control)-3px)] text-subhead font-semibold transition-colors', on ? 'bg-surface text-label shadow-card' : 'text-label-2 hover:text-label')}
                  >
                    {t}
                    <span className="sr-only"> months</span>
                  </button>
                );
              })}
            </div>
            <span className="block px-1 text-caption text-label-3">Months</span>
          </div>
          {renting.map((s) => {
            const original = programme.streams.find((x) => x.key === s.key);
            const neutral = original?.type === 'UNIT_RENTAL' ? original.monthlyRent : s.monthlyRent;
            const rent = value.rent[s.key] ?? s.monthlyRent;
            const cost = after?.streams.find((x) => x.key === s.key)?.unitCost ?? s.unitCost;
            const payback = rent > 0 ? Math.ceil(cost / rent) : null;
            const step = rent >= 200 ? 10 : rent >= 50 ? 5 : 1;
            return (
              <MoneyStepper
                key={s.key}
                label={`Monthly rent${renting.length > 1 ? `: ${s.label}` : ''}`}
                value={Math.round(rent)}
                neutral={Math.round(neutral)}
                step={step}
                suffix="a month"
                onChange={(v) => set({ rent: { ...value.rent, [s.key]: v } })}
                detail={
                  <>
                    {formatRand(rent * s.termMonths)} over {s.termMonths} months against {formatRand(cost)} cost.{' '}
                    {payback === null ? null : (
                      <span className={cn('font-semibold', payback <= s.termMonths / 2 ? 'text-positive' : payback <= s.termMonths ? 'text-caution' : 'text-negative')}>
                        {payback <= s.termMonths ? `Kit paid back in ${payback} months.` : 'Rent never pays the kit back within the term.'}
                      </span>
                    )}
                  </>
                }
              />
            );
          })}
        </div>
      ) : null}
    </Section>
  );
}

function SplitBar({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-footnote font-semibold">
        <span className="text-accent">{100 - value}% bought</span>
        <span className="text-positive">{value}% rented</span>
      </div>
      <div className="relative h-9">
        <div className="absolute inset-0 flex overflow-hidden rounded-[var(--radius-control)]" aria-hidden>
          <div className="bg-accent/80 transition-[width] duration-150" style={{ width: `${100 - value}%` }} />
          <div className="flex-1 bg-positive/70" />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={100 - value}
          onChange={(e) => onChange(100 - Number(e.target.value))}
          aria-label="Share bought"
          aria-valuetext={`${100 - value}% bought, ${value}% rented`}
          className="absolute inset-0 h-9 w-full cursor-ew-resize appearance-none bg-transparent [&::-moz-range-thumb]:h-9 [&::-moz-range-thumb]:w-2 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:h-9 [&::-webkit-slider-thumb]:w-2 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_0_2px_rgb(0_0_0/0.15)]"
        />
      </div>
    </div>
  );
}

// ───────────── Size and timing ─────────────

function SizeSection({ programme, before, value, set, unit }: { programme: ProgrammeInput; before: ProgrammeResult; value: WhatIf; set: (p: Partial<WhatIf>) => void; unit: string }) {
  const base = before.metrics.units;
  const start = Math.min(...programme.rollout.phases.map((p) => p.startMonth));
  const evergreen = programme.streams.filter((s) => s.type === 'UNIT_RECURRING' && s.openEnded && s.enabled);
  const renewalNeutral = evergreen[0]?.type === 'UNIT_RECURRING' ? evergreen[0].renewalPct : 100;
  return (
    <Section n={2} title="Size and timing" hint={`As modelled: ${formatNumber(Math.round(base))} ${unit} from month ${start}`}>
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-footnote font-medium text-label-2">Volume</span>
          <span className="num text-title-3 font-semibold">
            {formatNumber(Math.round((base * value.volumePct) / 100))} <span className="text-footnote font-medium text-label-2">{unit}</span>
          </span>
        </div>
        <Slider label={`Volume (${unit})`} hideLabel value={value.volumePct} neutral={100} onChange={(v) => set({ volumePct: v })} min={10} max={300} step={5} display={`${value.volumePct}% of the model`} />
        <div className="flex flex-wrap gap-1.5">
          {VOLUME_STEPS.map((v) => (
            <button key={v} type="button" onClick={() => set({ volumePct: v })} aria-pressed={value.volumePct === v} className={cn('min-h-8 rounded-full px-3 text-caption font-semibold', value.volumePct === v ? 'bg-accent text-accent-text' : 'bg-surface-2 text-label hover:bg-separator')}>
              {v === 100 ? 'As modelled' : `${v}%`}
            </button>
          ))}
        </div>
      </div>
      <NumberStepper
        label="Rollout starts"
        value={start + value.shiftMonths}
        neutral={start}
        min={Math.max(1, start - 6)}
        max={start + 12}
        onChange={(m) => set({ shiftMonths: m - start })}
        format={(m) => `Month ${m}`}
        detail={value.shiftMonths === 0 ? 'As modelled' : value.shiftMonths > 0 ? `${value.shiftMonths} months later than modelled` : `${-value.shiftMonths} months sooner than modelled`}
      />
      {evergreen.length ? (
        <Slider label="Renewals each year" value={value.renewalPct ?? renewalNeutral} neutral={renewalNeutral} onChange={(v) => set({ renewalPct: v === renewalNeutral ? null : v })} min={0} max={100} step={5} display={`${value.renewalPct ?? renewalNeutral}% renew`} />
      ) : null}
    </Section>
  );
}

// ───────────── Streams ─────────────

function StreamsSection({ programme, before, after, value, set }: { programme: ProgrammeInput; before: ProgrammeResult; after: ProgrammeResult | null; value: WhatIf; set: (p: Partial<WhatIf>) => void }) {
  return (
    <Section n={3} title="What’s in the deal" hint="Switch a line off to drop it; nudge price or cost. Cost changes hold the price, so they show in margin.">
      <ul className="space-y-2">
        {programme.streams.map((s) => {
          const on = value.enabled[s.key] ?? s.enabled;
          const b = before.streams.find((x) => x.key === s.key);
          const a = after?.streams.find((x) => x.key === s.key);
          const pc = value.price[s.key] ?? 0;
          const cc = value.cost[s.key] ?? 0;
          const per = s.type === 'PROJECT' ? '' : s.type === 'FIXED_RECURRING' || s.type === 'UNIT_RENTAL' ? '/mo' : s.type === 'UNIT_RECURRING' ? (s.period === 'YEAR' ? '/yr' : '/mo') : ' each';
          const gp = a ? a.gp : b?.gp;
          return (
            <li key={s.key} className={cn('rounded-[var(--radius-control)] border border-separator bg-surface p-3 transition-opacity', !on && 'opacity-55')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-subhead font-medium text-label">{s.label}</p>
                  <p className="text-caption text-label-2">
                    {STREAM_TYPE_LABEL[s.type]}
                    {on && gp !== undefined ? ` · ${formatRandCompact(gp)} gross profit` : ''}
                  </p>
                </div>
                <Switch checked={on} onChange={(v) => set({ enabled: { ...value.enabled, [s.key]: v } })} label={`Include ${s.label}`} />
              </div>
              {on ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {s.type === 'UNIT_RENTAL' ? (
                    <p className="self-center text-caption text-label-2">Rent is set under Structure.</p>
                  ) : (
                    <Nudge label="Price" amount={`${formatRand(a?.unitPrice ?? b?.unitPrice ?? 0)}${per}`} pct={pc} onChange={(v) => set({ price: { ...value.price, [s.key]: v } })} />
                  )}
                  <Nudge label="Cost" amount={`${formatRand(a?.unitCost ?? b?.unitCost ?? 0)}${per}`} pct={cc} onChange={(v) => set({ cost: { ...value.cost, [s.key]: v } })} goodDown />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

// ───────────── Outcome ─────────────

function Outcome({ before, after }: { before: ProgrammeResult; after: ProgrammeResult | null }) {
  if (!after) return <p className="rounded-[var(--radius-card)] bg-negative-soft p-4 text-subhead text-negative">This combination can’t be calculated. Undo the last change.</p>;
  const gpDelta = after.totals.gp - before.totals.gp;
  const be = (r: ProgrammeResult) => (r.metrics.peakFunding <= 0 ? 'Never negative' : r.metrics.breakevenMonth === null ? 'Not reached' : `Month ${r.metrics.breakevenMonth}`);
  const tiles: { label: string; b: number; a: number; goodUp: boolean }[] = [
    { label: 'Revenue', b: before.totals.revenue, a: after.totals.revenue, goodUp: true },
    { label: 'Cash profit', b: before.totals.cashProfit, a: after.totals.cashProfit, goodUp: true },
    { label: 'Peak funding', b: before.metrics.peakFunding, a: after.metrics.peakFunding, goodUp: false },
    { label: 'NPV', b: before.metrics.npv, a: after.metrics.npv, goodUp: true },
  ];
  return (
    <div className="space-y-3" aria-live="polite">
      <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
        <div className="text-footnote font-medium text-label-2">Gross profit</div>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span className="num text-[2rem] font-semibold leading-tight tracking-tight">{formatRandCompact(after.totals.gp)}</span>
          <Delta d={gpDelta} goodUp vs={before.totals.gp} />
        </div>
        <div className="mt-1 text-footnote text-label-2">
          Margin {after.totals.gm === null ? '—' : formatPercent(after.totals.gm)}
          {before.totals.gm !== null && after.totals.gm !== null && Math.abs(after.totals.gm - before.totals.gm) > 0.0005 ? ` (was ${formatPercent(before.totals.gm)})` : ''} · Cash positive: {be(after)}
          {be(after) !== be(before) ? ` (was ${be(before).toLowerCase()})` : ''}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-[var(--radius-control)] bg-surface p-3 shadow-card">
            <div className="text-caption font-medium text-label-2">{t.label}</div>
            <div className="num text-headline font-semibold">{formatRandCompact(t.a)}</div>
            <Delta d={t.a - t.b} goodUp={t.goodUp} vs={t.b} small />
          </div>
        ))}
      </div>
    </div>
  );
}

function Delta({ d, goodUp, vs, small }: { d: number; goodUp: boolean; vs: number; small?: boolean }) {
  if (Math.abs(d) < 1) return <span className={cn('num text-label-3', small ? 'text-caption' : 'text-footnote')}>No change</span>;
  const good = d > 0 === goodUp;
  const Icon = d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('num inline-flex items-center gap-0.5 font-semibold', good ? 'text-positive' : 'text-negative', small ? 'text-caption' : 'text-subhead')}>
      <Icon className={small ? 'size-3.5' : 'size-4'} aria-hidden />
      {formatRandCompact(Math.abs(d))}
      <span className="font-normal text-label-2">&nbsp;vs {formatRandCompact(vs)}</span>
    </span>
  );
}

function KeepBar({ disabled, onSaveCase, onApply }: { disabled: boolean; onSaveCase: (label: string) => void; onApply: () => void }) {
  const [naming, setNaming] = useState(false);
  const [label, setLabel] = useState('');
  if (naming)
    return (
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (label.trim().length < 2) return;
          onSaveCase(label.trim());
          setNaming(false);
          setLabel('');
        }}
      >
        <input autoFocus value={label} onChange={(e) => setLabel(e.target.value.slice(0, 80))} placeholder="Name it, e.g. 36-month rental at R350" aria-label="Case name" className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body" />
        <Button type="submit" disabled={label.trim().length < 2}>
          <Check className="size-4" aria-hidden /> Keep
        </Button>
        <Button variant="plain" onClick={() => setNaming(false)}>
          Cancel
        </Button>
      </form>
    );
  return (
    <div className="flex flex-wrap gap-2 border-t border-separator pt-4">
      <Button variant="secondary" disabled={disabled} onClick={() => setNaming(true)} className="flex-1">
        <BookmarkPlus className="size-4" aria-hidden /> Save as a case
      </Button>
      <Button disabled={disabled} onClick={onApply} className="flex-1">
        Make this the model
      </Button>
    </div>
  );
}

// ───────────── Small controls ─────────────

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-footnote font-bold text-accent" aria-hidden>
          {n}
        </span>
        <div>
          <h3 className="text-headline font-semibold">{title}</h3>
          {hint ? <p className="text-footnote text-label-2">{hint}</p> : null}
        </div>
      </div>
      <div className="space-y-4 sm:pl-10">{children}</div>
    </section>
  );
}

function RoundButton({ onClick, label, disabled, children }: { onClick: () => void; label: string; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-label hover:bg-separator disabled:opacity-40">
      {children}
    </button>
  );
}

function MoneyStepper({ label, value, neutral, step, suffix, onChange, detail }: { label: string; value: number; neutral: number; step: number; suffix: string; onChange: (v: number) => void; detail?: ReactNode }) {
  const [text, setText] = useState<string | null>(null);
  const moved = value !== neutral;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-footnote font-medium text-label-2">{label}</span>
        {moved ? (
          <button type="button" onClick={() => onChange(neutral)} className="text-caption font-semibold text-accent hover:underline">
            Back to {formatRand(neutral)}
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <RoundButton onClick={() => onChange(Math.max(0, value - step))} label={`Lower ${label} by R${step}`} disabled={value <= 0}>
          <Minus className="size-4" aria-hidden />
        </RoundButton>
        <label className={cn('flex min-h-12 flex-1 items-baseline justify-center gap-1 rounded-[var(--radius-control)] border bg-surface px-3', moved ? 'border-accent' : 'border-separator-strong')}>
          <span className="text-title-3 font-semibold text-label-2">R</span>
          <input
            inputMode="numeric"
            aria-label={label}
            value={text ?? String(value)}
            onFocus={() => setText(String(value))}
            onChange={(e) => {
              const t = e.target.value.replace(/[^\d]/g, '');
              setText(t);
              if (t !== '') onChange(Number(t));
            }}
            onBlur={() => setText(null)}
            className="num w-24 bg-transparent py-2 text-center text-title-3 font-semibold text-label focus:outline-none"
          />
          <span className="text-footnote text-label-2">{suffix}</span>
        </label>
        <RoundButton onClick={() => onChange(value + step)} label={`Raise ${label} by R${step}`}>
          <Plus className="size-4" aria-hidden />
        </RoundButton>
      </div>
      {detail ? <p className="text-caption text-label-2">{detail}</p> : null}
    </div>
  );
}

function NumberStepper({ label, value, neutral, min, max, onChange, format, detail }: { label: string; value: number; neutral: number; min: number; max: number; onChange: (v: number) => void; format: (v: number) => string; detail?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <span className="block text-footnote font-medium text-label-2">{label}</span>
        {detail ? <span className={cn('block text-caption', value === neutral ? 'text-label-3' : 'text-accent')}>{detail}</span> : null}
      </div>
      <div className="flex items-center gap-2">
        <RoundButton onClick={() => onChange(Math.max(min, value - 1))} label={`${label}: a month sooner`} disabled={value <= min}>
          <Minus className="size-4" aria-hidden />
        </RoundButton>
        <output className={cn('num min-w-24 text-center text-headline font-semibold', value !== neutral && 'text-accent')} aria-live="polite">
          {format(value)}
        </output>
        <RoundButton onClick={() => onChange(Math.min(max, value + 1))} label={`${label}: a month later`} disabled={value >= max}>
          <Plus className="size-4" aria-hidden />
        </RoundButton>
      </div>
    </div>
  );
}

function Nudge({ label, amount, pct, onChange, goodDown }: { label: string; amount: string; pct: number; onChange: (v: number) => void; goodDown?: boolean }) {
  const clamp = (v: number) => Math.max(-50, Math.min(100, v));
  const tone = pct === 0 ? 'text-label-3' : (pct < 0) === !!goodDown ? 'text-positive' : 'text-negative';
  return (
    <div className="rounded-[var(--radius-control)] bg-surface-2/70 p-2">
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-caption font-medium text-label-2">{label}</span>
        {pct ? (
          <button type="button" onClick={() => onChange(0)} className={cn('num text-caption font-semibold hover:underline', tone)} aria-label={`Reset ${label}`}>
            {signed(pct)} ×
          </button>
        ) : null}
      </div>
      <div className="mt-1 flex items-center justify-between gap-1">
        <button type="button" onClick={() => onChange(clamp(pct - 5))} aria-label={`${label} down 5%`} className="flex size-8 items-center justify-center rounded-full hover:bg-separator">
          <Minus className="size-3.5" aria-hidden />
        </button>
        <span className="num truncate text-footnote font-semibold text-label">{amount}</span>
        <button type="button" onClick={() => onChange(clamp(pct + 5))} aria-label={`${label} up 5%`} className="flex size-8 items-center justify-center rounded-full hover:bg-separator">
          <Plus className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="relative inline-flex h-[28px] w-[46px] shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]" style={{ background: checked ? 'var(--positive)' : 'var(--separator-strong)' }}>
      <span className={cn('absolute left-[2px] top-[2px] size-6 rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.2)] transition-transform duration-200', checked && 'translate-x-[18px]')} />
    </button>
  );
}

/** Compact before/after strip for small screens, where the outcome column sits below the controls. */
export function WhatIfDeltas({ before, after }: { before: ProgrammeResult; after: ProgrammeResult | null }) {
  const items: { label: string; b: number; a: number | null; goodUp: boolean }[] = [
    { label: 'Gross profit', b: before.totals.gp, a: after?.totals.gp ?? null, goodUp: true },
    { label: 'Peak funding', b: before.metrics.peakFunding, a: after?.metrics.peakFunding ?? null, goodUp: false },
    { label: 'NPV', b: before.metrics.npv, a: after?.metrics.npv ?? null, goodUp: true },
  ];
  return (
    <div className="sticky top-0 z-20 grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-card)] bg-separator shadow-card lg:hidden" aria-live="polite">
      {items.map((x) => {
        const d = x.a === null ? null : x.a - x.b;
        const good = d === null || Math.abs(d) < 1 ? null : (d > 0) === x.goodUp;
        return (
          <div key={x.label} className="bg-surface px-3 py-2">
            <div className="text-caption font-medium text-label-2">{x.label}</div>
            <div className="num text-subhead font-semibold">{x.a === null ? '—' : formatRandCompact(x.a)}</div>
            <div className={cn('num text-caption', good === null ? 'text-label-3' : good ? 'text-positive' : 'text-negative')}>{d === null ? '—' : Math.abs(d) < 1 ? 'No change' : `${d > 0 ? '+' : '−'}${formatRandCompact(Math.abs(d))}`}</div>
          </div>
        );
      })}
    </div>
  );
}
