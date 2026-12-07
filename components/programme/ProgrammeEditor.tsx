'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { cn } from '@/components/ui/cn';
import { Disclosure } from '@/components/ui/Disclosure';
import { parseProgramme, type ProgrammeInput, type Stream } from '@/lib/programme';
import { STATUSES, type Status } from '@/lib/programme/schema';
import { GROUP_COLOUR, GROUP_LABEL, STATUS_LABEL, STREAM_TYPE_LABEL } from '@/lib/programme/labels';

const selectCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-subhead text-label';
const inputCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';

function Group({ title, children, detail }: { title: string; children: React.ReactNode; detail?: string }) {
  return (
    <section className="space-y-1.5">
      <h3 className="px-1 text-footnote uppercase tracking-[0.02em] text-label-2">{title}</h3>
      <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">{children}</div>
      {detail ? <p className="px-1 text-footnote text-label-2">{detail}</p> : null}
    </section>
  );
}

function StatusSelect({ label, value, onChange }: { label: string; value: Status; onChange: (s: Status) => void }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block px-1 text-footnote font-medium text-label-2">{label}</span>
      <select className={selectCls} value={value} onChange={(e) => onChange(e.target.value as Status)}>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Inputs for a programme. Every change updates the figures on the page straight away; nothing is
 * stored until Save. The common inputs are fields; the full structure (adding streams, cases and
 * assumptions) is editable as JSON under Advanced, validated before it is accepted.
 */
export function ProgrammeEditor({ value, onChange }: { value: ProgrammeInput; onChange: (p: ProgrammeInput) => void }) {
  const set = <K extends keyof ProgrammeInput>(k: K, v: ProgrammeInput[K]) => onChange({ ...value, [k]: v });
  const setStream = (i: number, patch: Partial<Stream>) => onChange({ ...value, streams: value.streams.map((s, j) => (j === i ? ({ ...s, ...patch } as Stream) : s)) });
  const phases = value.rollout.phases;
  const setPhase = (i: number, patch: Partial<(typeof phases)[number]>) => set('rollout', { ...value.rollout, phases: phases.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  return (
    <div className="space-y-5 rounded-[var(--radius-card)] bg-surface-2 p-4 md:p-5">
      <Group title="Programme">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <NumberField label="Horizon" suffix="months" integer value={value.horizonMonths} onChange={(n) => set('horizonMonths', Math.max(6, Math.round(n)))} />
          <NumberField label="Window for “first N months”" suffix="months" integer value={value.windowMonths} onChange={(n) => set('windowMonths', Math.max(1, Math.round(n)))} />
          <NumberField label="Discount rate" suffix="%" value={value.discountRatePct} onChange={(n) => set('discountRatePct', n)} />
          <NumberField label="Funding rate" suffix="%" value={value.fundingRatePct} onChange={(n) => set('fundingRatePct', n)} />
          <label className="block">
            <span className="mb-1 block px-1 text-footnote font-medium text-label-2">Funding cost charged on</span>
            <select className={selectCls} value={value.fundingBasis} onChange={(e) => set('fundingBasis', e.target.value as ProgrammeInput['fundingBasis'])}>
              <option value="RENTAL_BOOK">The rental book only</option>
              <option value="PROGRAMME">The whole programme</option>
              <option value="NONE">Nothing</option>
            </select>
          </label>
          <NumberField label="Rand per US dollar" prefix="R" value={value.fxRate} onChange={(n) => set('fxRate', n)} />
          <NumberField label="Landed factor" suffix="×" value={value.landedFactor} decimals={3} onChange={(n) => set('landedFactor', n)} />
          <NumberField label="Yearly price escalation" suffix="%" value={value.escalationPct} onChange={(n) => set('escalationPct', n)} />
        </div>
      </Group>

      {value.drivers.length ? (
        <Group title="Sizing">
          <div className="space-y-3">
            {value.drivers.map((d, i) => (
              <div key={d.key} className="grid grid-cols-[1fr_9rem] items-end gap-3 md:grid-cols-[1fr_10rem_12rem]">
                <NumberField label={d.label} suffix={d.unit} value={d.value} decimals={0} onChange={(n) => set('drivers', value.drivers.map((x, j) => (j === i ? { ...x, value: n } : x)))} />
                <StatusSelect label="Basis" value={d.status} onChange={(s) => set('drivers', value.drivers.map((x, j) => (j === i ? { ...x, status: s } : x)))} />
              </div>
            ))}
          </div>
        </Group>
      ) : null}

      <Group title={`Rollout (${value.rollout.unitLabel})`} detail={value.rollout.driver ? `Phases with a % are sized from “${value.drivers.find((d) => d.key === value.rollout.driver)?.label ?? value.rollout.driver}”.` : undefined}>
        <div className="space-y-3">
          {phases.map((p, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-3 md:grid-cols-[1fr_7rem_7rem_9rem_auto]">
              <label className="col-span-2 block md:col-span-1">
                <span className="mb-1 block px-1 text-footnote font-medium text-label-2">Phase</span>
                <input className={inputCls} value={p.label} onChange={(e) => setPhase(i, { label: e.target.value })} />
              </label>
              <NumberField label="From month" integer value={p.startMonth} onChange={(n) => setPhase(i, { startMonth: Math.max(1, Math.round(n)) })} />
              <NumberField label="To month" integer value={p.endMonth} onChange={(n) => setPhase(i, { endMonth: Math.max(1, Math.round(n)) })} />
              {p.pct !== undefined ? (
                <NumberField label="% of total" suffix="%" value={p.pct} decimals={4} onChange={(n) => setPhase(i, { pct: n })} />
              ) : (
                <NumberField label="Units" decimals={0} value={p.units ?? 0} onChange={(n) => setPhase(i, { units: n })} />
              )}
              <Button variant="plain" aria-label={`Remove ${p.label}`} onClick={() => set('rollout', { ...value.rollout, phases: phases.filter((_, j) => j !== i) })}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            onClick={() => {
              const last = phases.at(-1);
              const start = last ? last.endMonth + 1 : 1;
              set('rollout', { ...value.rollout, phases: [...phases, { label: `Phase ${phases.length + 1}`, startMonth: start, endMonth: start + 11, units: 0 }] });
            }}
          >
            <Plus className="size-4" aria-hidden /> Add phase
          </Button>
        </div>
      </Group>

      <Group title="Streams" detail="Untick a stream to switch it off. Share is the part of the rollout that takes this route (e.g. bought vs rented).">
        <div className="divide-y divide-separator">
          {value.streams.map((s, i) => (
            <StreamRow key={s.key} s={s} onChange={(patch) => setStream(i, patch)} />
          ))}
        </div>
      </Group>

      {value.gates.length ? (
        <Group title="Gates" detail="A probability makes the gate count in the risk-weighted figures. Leave it blank for a plain milestone.">
          <div className="space-y-3">
            {value.gates.map((g, i) => (
              <div key={i} className="grid grid-cols-[1fr_7rem_9rem] items-end gap-3">
                <label className="block">
                  <span className="mb-1 block px-1 text-footnote font-medium text-label-2">Gate</span>
                  <input className={inputCls} value={g.label} onChange={(e) => set('gates', value.gates.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                </label>
                <NumberField label="Month" integer value={g.month} onChange={(n) => set('gates', value.gates.map((x, j) => (j === i ? { ...x, month: Math.max(1, Math.round(n)) } : x)))} />
                <NumberField label="Chance of Go" suffix="%" value={g.probabilityPct ?? 0} onChange={(n) => set('gates', value.gates.map((x, j) => (j === i ? { ...x, probabilityPct: n > 0 ? Math.min(100, n) : undefined } : x)))} />
              </div>
            ))}
          </div>
        </Group>
      ) : null}

      <AdvancedJson value={value} onChange={onChange} />
    </div>
  );
}

function StreamRow({ s, onChange }: { s: Stream; onChange: (p: Partial<Stream>) => void }) {
  return (
    <div className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-11 items-center gap-2.5">
          <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={s.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
          <span className="size-2.5 rounded-[3px]" style={{ background: GROUP_COLOUR[s.group] }} aria-hidden />
          <span className="font-medium">{s.label}</span>
        </label>
        <span className="text-caption text-label-2">
          {GROUP_LABEL[s.group]} · {STREAM_TYPE_LABEL[s.type]}
          {s.billing === 'BUNDLED' ? ' · price bundled' : ''}
        </span>
      </div>
      <div className={cn('grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6', !s.enabled && 'opacity-50')}>
        {s.type === 'PROJECT' ? (
          <>
            <NumberField label="Price" prefix="R" value={s.price} onChange={(n) => onChange({ price: n })} />
            <StatusSelect label="Price basis" value={s.priceStatus} onChange={(v) => onChange({ priceStatus: v })} />
            <NumberField label="Our cost" prefix="R" value={s.cost} onChange={(n) => onChange({ cost: n })} />
            <StatusSelect label="Cost basis" value={s.costStatus} onChange={(v) => onChange({ costStatus: v })} />
            <NumberField label="Work from month" integer value={s.costMonths.startMonth} onChange={(n) => onChange({ costMonths: { ...s.costMonths, startMonth: Math.max(1, Math.round(n)) } })} />
            <NumberField label="Work to month" integer value={s.costMonths.endMonth} onChange={(n) => onChange({ costMonths: { ...s.costMonths, endMonth: Math.max(1, Math.round(n)) } })} />
          </>
        ) : s.type === 'FIXED_RECURRING' ? (
          <>
            <NumberField label="Price a month" prefix="R" value={s.monthlyPrice} onChange={(n) => onChange({ monthlyPrice: n })} />
            <StatusSelect label="Price basis" value={s.priceStatus} onChange={(v) => onChange({ priceStatus: v })} />
            <NumberField label="Cost a month" prefix="R" value={s.monthlyCost} onChange={(n) => onChange({ monthlyCost: n })} />
            <StatusSelect label="Cost basis" value={s.costStatus} onChange={(v) => onChange({ costStatus: v })} />
            <NumberField label="From month" integer value={s.startMonth} onChange={(n) => onChange({ startMonth: Math.max(1, Math.round(n)) })} />
            <NumberField label="For" suffix="months" integer value={s.months} onChange={(n) => onChange({ months: Math.max(1, Math.round(n)) })} />
          </>
        ) : (
          <>
            {s.costUsd !== undefined ? (
              <NumberField label={`Cost${s.landed ? ' (landed)' : ''}`} prefix="$" value={s.costUsd} onChange={(n) => onChange({ costUsd: n })} />
            ) : (
              <NumberField label="Unit cost" prefix="R" value={s.unitCost} onChange={(n) => onChange({ unitCost: n })} />
            )}
            <StatusSelect label="Cost basis" value={s.costStatus} onChange={(v) => onChange({ costStatus: v })} />
            {s.type === 'UNIT_RENTAL' ? (
              <>
                <NumberField label="Rent a month" prefix="R" value={s.monthlyRent} onChange={(n) => onChange({ monthlyRent: n })} />
                <NumberField label="Term" suffix="months" integer value={s.termMonths} onChange={(n) => onChange({ termMonths: Math.max(1, Math.round(n)) })} />
                <NumberField label="Bad debt" suffix="% of rent" value={s.badDebtPct} onChange={(n) => onChange({ badDebtPct: Math.min(100, n) })} />
                <NumberField label="Warranty" suffix="% a year" value={s.warrantyPctPerYear} onChange={(n) => onChange({ warrantyPctPerYear: Math.min(100, n) })} />
              </>
            ) : s.marginPct !== undefined && s.marginPct !== null ? (
              <>
                <NumberField label="Margin on price" suffix="%" value={s.marginPct} onChange={(n) => onChange({ marginPct: Math.min(95, n) })} />
                <StatusSelect label="Price basis" value={s.priceStatus} onChange={(v) => onChange({ priceStatus: v })} />
              </>
            ) : (
              <>
                <NumberField label={s.type === 'UNIT_RECURRING' ? `Price a ${s.period === 'YEAR' ? 'year' : 'month'}` : 'Unit price'} prefix="R" value={s.unitPrice} onChange={(n) => onChange({ unitPrice: n })} />
                <StatusSelect label="Price basis" value={s.priceStatus} onChange={(v) => onChange({ priceStatus: v })} />
              </>
            )}
            {s.type === 'UNIT_RECURRING' ? <NumberField label="Renew each year" suffix="%" value={s.renewalPct} onChange={(n) => onChange({ renewalPct: Math.min(100, n) })} /> : null}
            <NumberField label="Share of rollout" suffix="%" value={s.sharePct} onChange={(n) => onChange({ sharePct: Math.min(100, n) })} />
          </>
        )}
      </div>
    </div>
  );
}

function AdvancedJson({ value, onChange }: { value: ProgrammeInput; onChange: (p: ProgrammeInput) => void }) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 2));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(JSON.stringify(value, null, 2)), [value]);
  const apply = () => {
    try {
      onChange(parseProgramme(JSON.parse(text)));
      setError(null);
    } catch (e) {
      setError(e instanceof SyntaxError ? `Not valid JSON: ${e.message}` : (e as Error).message);
    }
  };
  return (
    <Disclosure label="Advanced: the whole programme as JSON" summary="Add streams, cases, gates, milestones and assumptions">
      <div className="space-y-2">
        <textarea aria-label="Programme JSON" spellCheck={false} className="h-96 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface p-3 font-mono text-caption text-label" value={text} onChange={(e) => setText(e.target.value)} />
        {error ? <p className="text-footnote text-negative">{error}</p> : null}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={apply}>
            Apply JSON
          </Button>
          <Button variant="plain" onClick={() => setText(JSON.stringify(value, null, 2))}>
            Reset
          </Button>
        </div>
      </div>
    </Disclosure>
  );
}
