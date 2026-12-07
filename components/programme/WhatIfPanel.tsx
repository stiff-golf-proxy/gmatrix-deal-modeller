'use client';

import { BookmarkPlus, Check, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Slider } from '@/components/ui/Slider';
import { cn } from '@/components/ui/cn';
import { formatNumber, formatRand, formatRandCompact } from '@/lib/format';
import type { ProgrammeInput, ProgrammeResult, Stream } from '@/lib/programme';
import { STREAM_TYPE_LABEL } from '@/lib/programme/labels';
import { currentRentalShare, isUnchanged, NO_CHANGE, supplyShape, type Supply, type WhatIf } from '@/lib/programme/whatif';

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`;
const TERMS = [12, 24, 36, 48, 60];

/**
 * Live controls over an opportunity model. Every move reruns the model in the browser; nothing is
 * saved until "Save as a case" or "Make this the model".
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
  /** The case being looked at, before what-if changes. */
  programme: ProgrammeInput;
  /** After the changes (includes any rented or bought twins). */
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
  const [naming, setNaming] = useState(false);
  const [label, setLabel] = useState('');
  const shape = supplyShape(programme);
  const unit = programme.rollout.unitLabel;
  const baseUnits = before.metrics.units;
  const renting = adjusted.streams.filter((s): s is Extract<Stream, { type: 'UNIT_RENTAL' }> => s.type === 'UNIT_RENTAL' && s.enabled && s.sharePct > 0);
  const evergreen = programme.streams.filter((s) => s.type === 'UNIT_RECURRING' && s.openEnded && s.enabled);
  const renewalNeutral = evergreen[0]?.type === 'UNIT_RECURRING' ? evergreen[0].renewalPct : 100;
  const resultFor = (r: ProgrammeResult | null, key: string) => r?.streams.find((s) => s.key === key);
  const unchanged = isUnchanged(value);

  return (
    <Card className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-headline font-semibold">
            <SlidersHorizontal className="size-5 text-accent" aria-hidden /> What if
          </h2>
          <p className="mt-0.5 text-footnote text-label-2">Move anything below and every figure on the page updates. Nothing is saved until you keep it.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="plain" onClick={() => onChange(NO_CHANGE)} disabled={unchanged}>
            <RotateCcw className="size-4" aria-hidden /> Reset all
          </Button>
          <Button variant="secondary" onClick={onClose} aria-label="Close what if">
            <X className="size-4" aria-hidden /> Close
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {shape !== 'NONE' ? (
          <section className="space-y-4 rounded-[var(--radius-control)] bg-surface-2/60 p-4">
            <h3 className="text-subhead font-semibold">How the {unit} are supplied</h3>
            <SegmentedControl<Supply>
              label="Sale or rental"
              value={value.supply}
              onChange={(supply) => set({ supply, rentalSharePct: supply === 'MIX' && value.supply !== 'MIX' ? Math.max(10, Math.min(90, currentRentalShare(programme) || 50)) : value.rentalSharePct })}
              segments={[
                { value: 'AS_MODELLED', label: 'As modelled' },
                { value: 'SALE', label: 'Sale' },
                { value: 'RENTAL', label: 'Rental' },
                { value: 'MIX', label: 'Mix' },
              ]}
            />
            {value.supply === 'MIX' ? <Slider label="Share rented" value={value.rentalSharePct} onChange={(v) => set({ rentalSharePct: v })} min={0} max={100} step={5} display={`${value.rentalSharePct}% rented · ${100 - value.rentalSharePct}% bought`} /> : null}
            {renting.length ? (
              <>
                <div className="space-y-1.5">
                  <span className="block text-footnote font-medium text-label-2">Rental term</span>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Rental term">
                    {[null, ...TERMS].map((t) => (
                      <button
                        key={t ?? 'model'}
                        type="button"
                        role="radio"
                        aria-checked={value.rentalTermMonths === t}
                        onClick={() => set({ rentalTermMonths: t })}
                        className={cn('min-h-9 rounded-full px-3 text-footnote font-semibold', value.rentalTermMonths === t ? 'bg-accent text-accent-text' : 'bg-surface text-label shadow-card hover:bg-separator')}
                      >
                        {t === null ? 'As modelled' : `${t} months`}
                      </button>
                    ))}
                  </div>
                </div>
                {renting.map((s) => {
                  const original = programme.streams.find((x) => x.key === s.key);
                  const neutral = original?.type === 'UNIT_RENTAL' ? original.monthlyRent : s.monthlyRent;
                  const current = value.rent[s.key] ?? s.monthlyRent;
                  const max = Math.max(50, Math.ceil((neutral * 3) / 10) * 10);
                  return (
                    <Slider
                      key={s.key}
                      label={`Monthly rent — ${s.label}`}
                      value={Math.round(current)}
                      neutral={Math.round(neutral)}
                      onChange={(v) => set({ rent: { ...value.rent, [s.key]: v } })}
                      min={0}
                      max={max}
                      step={1}
                      display={`${formatRand(current)} a month`}
                      detail={`${formatRand(current * s.termMonths)} over ${s.termMonths} months against ${formatRand(resultFor(after, s.key)?.unitCost ?? s.unitCost)} cost per unit.`}
                    />
                  );
                })}
              </>
            ) : null}
          </section>
        ) : null}

        <section className="space-y-4 rounded-[var(--radius-control)] bg-surface-2/60 p-4">
          <h3 className="text-subhead font-semibold">Volume and timing</h3>
          <Slider
            label={`Volume (${unit})`}
            value={value.volumePct}
            neutral={100}
            onChange={(v) => set({ volumePct: v })}
            min={10}
            max={300}
            step={5}
            display={`${formatNumber(Math.round((baseUnits * value.volumePct) / 100))} · ${value.volumePct}%`}
            detail={`As modelled: ${formatNumber(Math.round(baseUnits))} ${unit}.`}
          />
          <Slider
            label="Rollout starts"
            value={value.shiftMonths}
            neutral={0}
            onChange={(v) => set({ shiftMonths: v })}
            min={-6}
            max={12}
            step={1}
            display={value.shiftMonths === 0 ? 'As modelled' : value.shiftMonths > 0 ? `${value.shiftMonths} month${value.shiftMonths === 1 ? '' : 's'} later` : `${-value.shiftMonths} month${value.shiftMonths === -1 ? '' : 's'} sooner`}
          />
          {evergreen.length ? (
            <Slider
              label="Renewals each year (evergreen services)"
              value={value.renewalPct ?? renewalNeutral}
              neutral={renewalNeutral}
              onChange={(v) => set({ renewalPct: v === renewalNeutral ? null : v })}
              min={0}
              max={100}
              step={5}
              display={`${value.renewalPct ?? renewalNeutral}%`}
            />
          ) : null}
        </section>
      </div>

      <section className="space-y-2">
        <h3 className="text-subhead font-semibold">Prices and costs by stream</h3>
        <p className="text-footnote text-label-2">Moving a cost holds the price where it is, so the change shows up in margin. Untick a stream to take it out of the deal.</p>
        <div className="divide-y divide-separator rounded-[var(--radius-control)] border border-separator">
          {programme.streams.map((s) => {
            const on = value.enabled[s.key] ?? s.enabled;
            const b = resultFor(before, s.key);
            const a = resultFor(after, s.key);
            const pc = value.price[s.key] ?? 0;
            const cc = value.cost[s.key] ?? 0;
            const rental = s.type === 'UNIT_RENTAL';
            const per = s.type === 'PROJECT' ? '' : s.type === 'FIXED_RECURRING' || rental ? ' a month' : s.type === 'UNIT_RECURRING' ? (s.period === 'YEAR' ? ' a year' : ' a month') : ' each';
            return (
              <div key={s.key} className={cn('grid gap-3 p-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center', !on && 'opacity-60')}>
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={on} onChange={(e) => set({ enabled: { ...value.enabled, [s.key]: e.target.checked } })} className="mt-1 size-4 shrink-0 accent-[var(--accent)]" />
                  <span className="min-w-0">
                    <span className="block text-subhead font-medium text-label">{s.label}</span>
                    <span className="block text-caption text-label-2">{STREAM_TYPE_LABEL[s.type]}</span>
                  </span>
                </label>
                {rental ? (
                  <p className="text-footnote text-label-2 md:col-span-1">Rent is set above.</p>
                ) : (
                  <Slider
                    label="Price"
                    value={pc}
                    neutral={0}
                    onChange={(v) => set({ price: { ...value.price, [s.key]: v } })}
                    min={-50}
                    max={100}
                    step={1}
                    display={`${formatRand(a?.unitPrice ?? b?.unitPrice ?? 0)}${per}${pc ? ` (${signed(pc)})` : ''}`}
                  />
                )}
                <Slider
                  label="Cost"
                  value={cc}
                  neutral={0}
                  onChange={(v) => set({ cost: { ...value.cost, [s.key]: v } })}
                  min={-50}
                  max={100}
                  step={1}
                  display={`${formatRand(a?.unitCost ?? b?.unitCost ?? 0)}${per}${cc ? ` (${signed(cc)})` : ''}`}
                />
              </div>
            );
          })}
        </div>
      </section>

      {canSave ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-separator pt-4">
          {naming ? (
            <form
              className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
              onSubmit={(e) => {
                e.preventDefault();
                if (label.trim().length < 2) return;
                onSaveCase(label.trim());
                setNaming(false);
                setLabel('');
              }}
            >
              <input
                autoFocus
                value={label}
                onChange={(e) => setLabel(e.target.value.slice(0, 80))}
                placeholder="Name this case, e.g. 36-month rental at R350"
                aria-label="Case name"
                className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body sm:w-80"
              />
              <Button type="submit" disabled={label.trim().length < 2}>
                <Check className="size-4" aria-hidden /> Keep
              </Button>
              <Button variant="plain" onClick={() => setNaming(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <>
              <Button variant="secondary" disabled={unchanged || !after} onClick={() => setNaming(true)}>
                <BookmarkPlus className="size-4" aria-hidden /> Save as a case
              </Button>
              <Button disabled={unchanged || !after} onClick={onApply}>
                Make this the model
              </Button>
            </>
          )}
        </div>
      ) : null}
    </Card>
  );
}

/** Before/after headline figures; sticks to the top of the screen while the panel is open. */
export function WhatIfDeltas({ before, after }: { before: ProgrammeResult; after: ProgrammeResult | null }) {
  const items: { label: string; b: number; a: number | null; goodUp: boolean }[] = [
    { label: 'Revenue', b: before.totals.revenue, a: after?.totals.revenue ?? null, goodUp: true },
    { label: 'Gross profit', b: before.totals.gp, a: after?.totals.gp ?? null, goodUp: true },
    { label: 'Cash profit', b: before.totals.cashProfit, a: after?.totals.cashProfit ?? null, goodUp: true },
    { label: 'Peak funding', b: before.metrics.peakFunding, a: after?.metrics.peakFunding ?? null, goodUp: false },
    { label: 'NPV', b: before.metrics.npv, a: after?.metrics.npv ?? null, goodUp: true },
  ];
  return (
    <div className="sticky top-0 z-20 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] bg-separator shadow-card sm:grid-cols-3 lg:grid-cols-5" aria-live="polite">
      {items.map((x) => {
        const d = x.a === null ? null : x.a - x.b;
        const good = d === null || Math.abs(d) < 1 ? null : (d > 0) === x.goodUp;
        return (
          <div key={x.label} className="bg-surface px-4 py-2.5">
            <div className="text-caption font-medium text-label-2">{x.label}</div>
            <div className="num text-headline font-semibold">{x.a === null ? '—' : formatRandCompact(x.a)}</div>
            <div className={cn('num text-caption', good === null ? 'text-label-3' : good ? 'text-positive' : 'text-negative')}>
              {d === null ? 'Can’t calculate' : Math.abs(d) < 1 ? 'No change' : `${d > 0 ? '+' : '−'}${formatRandCompact(Math.abs(d))} vs ${formatRandCompact(x.b)}`}
            </div>
          </div>
        );
      })}
    </div>
  );
}
