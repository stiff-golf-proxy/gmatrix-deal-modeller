'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';
import { NumberField } from '@/components/ui/NumberField';
import { cn } from '@/components/ui/cn';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';
import type { CostSource, Milestone, PriceRule, QtyRule, ScenarioDraft } from '@/lib/deals/scenario';

export const selectCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-subhead text-label disabled:opacity-60';
export const inputCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';

export function Section({ title, footer, children, flash, action }: { title: string; footer?: React.ReactNode; children: React.ReactNode; flash?: boolean; action?: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <div className="flex items-end justify-between gap-3 px-4">
        <h2 className="text-footnote uppercase tracking-[0.02em] text-label-2">{title}</h2>
        {action}
      </div>
      {/* flash: the advisor just changed something here (brief §11.2) */}
      <div className={cn('overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card ring-2 ring-transparent transition-[box-shadow,--tw-ring-color] duration-700 [&>*+*]:border-t [&>*+*]:border-separator', flash && 'ring-accent')}>{children}</div>
      {footer ? <div className="px-4 text-footnote text-label-2">{footer}</div> : null}
    </section>
  );
}

export function Field({ label, children, className }: { label: string; children: (id: string) => React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1 block px-1 text-footnote font-medium text-label-2">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

export function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 px-1 text-subhead">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 shrink-0 accent-[var(--accent)]" />
      <span>
        {label}
        {hint ? <span className="block text-footnote text-label-2">{hint}</span> : null}
      </span>
    </label>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="flex size-11 shrink-0 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative">
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

export function AddButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 items-center gap-2 px-4 text-body text-accent">
      <Plus className="size-4" aria-hidden /> {children}
    </button>
  );
}

// ── Quantity ──

export type QtyOption = { value: string; label: string };

export function qtyValue(rule: QtyRule | undefined): string {
  if (!rule || rule.mode === 'FIXED') return 'FIXED';
  if (rule.mode === 'DRIVER') return `D:${rule.driver}`;
  return rule.lines.length ? `L:${rule.lines[0]}` : 'ALL';
}

export function qtyRule(value: string, prev: QtyRule | undefined): QtyRule {
  const per = prev && prev.mode !== 'FIXED' ? prev.per : 1;
  if (value === 'FIXED') return { mode: 'FIXED' };
  if (value === 'ALL') return { mode: 'LINES', lines: [], per };
  if (value.startsWith('L:')) return { mode: 'LINES', lines: [value.slice(2)], per };
  return { mode: 'DRIVER', driver: value.slice(2), per };
}

export function driverOptions(d: ScenarioDraft): QtyOption[] {
  return d.worksheet.drivers.map((x) => ({ value: `D:${x.key}`, label: `Per ${x.label.toLowerCase()} (${formatNumber(x.value)})` }));
}

/** Fixed quantity, or a multiple of a sizing driver / hardware line. */
export function QtyInput({ label, rule, quantity, options, onChange }: { label: string; rule: QtyRule | undefined; quantity: number; options: QtyOption[]; onChange: (patch: { qty: QtyRule; quantity?: number }) => void }) {
  const v = qtyValue(rule);
  const fixed = v === 'FIXED';
  return (
    <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
      <Field label={label}>
        {(id) => (
          <select id={id} className={selectCls} value={v} onChange={(e) => onChange({ qty: qtyRule(e.target.value, rule) })}>
            <option value="FIXED">Fixed quantity</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {fixed ? (
        <NumberField label="Quantity" integer max={10_000_000} value={quantity} onChange={(q) => onChange({ qty: { mode: 'FIXED' }, quantity: q })} />
      ) : (
        <NumberField label="Multiply by" max={1_000_000} decimals={4} value={rule && rule.mode !== 'FIXED' ? rule.per : 1} onChange={(per) => onChange({ qty: { ...(rule as Exclude<QtyRule, { mode: 'FIXED' }>), per } })} hint={`= ${formatNumber(quantity)}`} />
      )}
    </div>
  );
}

// ── Cost ──

/** Rand cost, or a dollar cost converted at the scenario's FX rate (and landed factor). */
export function CostInput({ label, src, unitCost, fx, landedFactor, showLanded, onChange }: { label: string; src: CostSource | undefined; unitCost: number; fx: number; landedFactor: number; showLanded: boolean; onChange: (patch: { cost: CostSource; unitCost?: number }) => void }) {
  const cur = src?.currency ?? 'ZAR';
  const s: CostSource = src ?? { currency: 'ZAR', usd: 0, landed: showLanded };
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-end gap-1.5">
        <div className="min-w-0 flex-1">
          {cur === 'USD' ? (
            <NumberField label={label} prefix="$" decimals={4} value={s.usd} onChange={(usd) => onChange({ cost: { ...s, usd } })} />
          ) : (
            <NumberField label={label} prefix="R" decimals={4} value={unitCost} onChange={(c) => onChange({ cost: { ...s, currency: 'ZAR' }, unitCost: c })} />
          )}
        </div>
        <button
          type="button"
          onClick={() => onChange(cur === 'USD' ? { cost: { ...s, currency: 'ZAR' }, unitCost } : { cost: { ...s, currency: 'USD', usd: s.usd || Math.round((unitCost / fx) * 10000) / 10000 } })}
          aria-label={cur === 'USD' ? 'Enter cost in rand' : 'Enter cost in dollars'}
          className="min-h-11 shrink-0 rounded-[var(--radius-control)] bg-surface-2 px-2.5 text-subhead font-semibold text-accent hover:bg-separator"
        >
          {cur === 'USD' ? 'USD' : 'ZAR'}
        </button>
      </div>
      {cur === 'USD' ? (
        <div className="flex flex-wrap items-center justify-between gap-x-2 px-1 text-footnote text-label-2">
          <span className="num">= {formatRand(unitCost, 2)}</span>
          {showLanded ? (
            <label className="inline-flex cursor-pointer items-center gap-1">
              <input type="checkbox" checked={s.landed} onChange={(e) => onChange({ cost: { ...s, landed: e.target.checked } })} className="accent-[var(--accent)]" />
              landed ×{landedFactor}
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ── Price ──

export function priceValue(rule: PriceRule | undefined): 'MANUAL' | 'TARGET' | 'OWN' {
  if (!rule || rule.mode === 'MANUAL') return 'MANUAL';
  return rule.marginPct === null ? 'TARGET' : 'OWN';
}

/** A typed price, or one set from the scenario's target margin or the line's own margin. */
export function PriceInput({ label, rule, price, target, onChange }: { label: string; rule: PriceRule | undefined; price: number; target: number; onChange: (patch: { price: PriceRule; unitPrice?: number }) => void }) {
  const mode = priceValue(rule);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
      <Field label="Priced by">
        {(id) => (
          <select
            id={id}
            className={selectCls}
            value={mode}
            onChange={(e) => {
              const m = e.target.value;
              onChange({ price: m === 'MANUAL' ? { mode: 'MANUAL' } : { mode: 'MARGIN', marginPct: m === 'TARGET' ? null : target } });
            }}
          >
            <option value="MANUAL">Set price</option>
            <option value="TARGET">Target {formatNumber(target, target % 1 ? 1 : 0)}%</option>
            <option value="OWN">Own margin</option>
          </select>
        )}
      </Field>
      {mode === 'MANUAL' ? (
        <NumberField label={label} prefix="R" value={price} onChange={(p) => onChange({ price: { mode: 'MANUAL' }, unitPrice: p })} />
      ) : mode === 'OWN' ? (
        <NumberField label="Margin" suffix="%" max={95} value={(rule as { marginPct: number }).marginPct} onChange={(m) => onChange({ price: { mode: 'MARGIN', marginPct: m } })} hint={`Price ${formatRand(price, 2)}`} />
      ) : (
        <div className="min-w-0">
          <span className="mb-1 block px-1 text-footnote font-medium text-label-2">{label}</span>
          <div className="num flex min-h-11 items-center justify-end rounded-[var(--radius-control)] bg-surface-2 px-3 text-body">{formatRand(price, 2)}</div>
        </div>
      )}
    </div>
  );
}

/** Extended cost · sell · GP · GM for one line. */
export function LineFigures({ quantity, unitCost, unitPrice, suffix, priceLabel = 'Sell' }: { quantity: number; unitCost: number; unitPrice: number | null; suffix?: string; priceLabel?: string }) {
  const cost = quantity * unitCost;
  const sell = unitPrice === null ? null : quantity * unitPrice;
  const gp = sell === null ? null : sell - cost;
  return (
    <div className="num flex flex-wrap gap-x-4 gap-y-0.5 text-footnote text-label-2">
      <span>
        Cost <span className="text-label">{formatRand(cost)}</span>
        {suffix}
      </span>
      {sell !== null ? (
        <>
          <span>
            {priceLabel} <span className="text-label">{formatRand(sell)}</span>
            {suffix}
          </span>
          <span>
            GP <span className={cn('font-medium', gp! < 0 ? 'text-negative' : 'text-label')}>{formatRand(gp!)}</span>
          </span>
          <span>{formatPercent(sell ? gp! / sell : null)}</span>
        </>
      ) : null}
    </div>
  );
}

// ── Milestones ──

export function MilestoneEditor({ label, rows, onChange, emptyText, presets }: { label: string; rows: Milestone[]; onChange: (rows: Milestone[]) => void; emptyText: string; presets: { label: string; rows: Milestone[] }[] }) {
  const total = rows.reduce((s, r) => s + r.pct, 0);
  const off = rows.length > 0 && Math.abs(total - 100) > 0.01;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-subhead font-medium">{label}</span>
        <div className="flex flex-wrap gap-1">
          {presets.map((p) => (
            <button key={p.label} type="button" onClick={() => onChange(p.rows)} className="min-h-9 rounded-full bg-surface-2 px-3 text-footnote font-medium text-accent hover:bg-separator">
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? <p className="px-1 text-footnote text-label-2">{emptyText}</p> : null}
      {rows.map((r, i) => (
        <div key={i} className="flex items-end gap-2">
          <NumberField label="Month" integer max={120} suffix="mo" value={r.month} onChange={(month) => onChange(rows.map((x, j) => (j === i ? { ...x, month } : x)))} className="w-28" hint={i === 0 && r.month === 0 ? 'On order' : undefined} />
          <NumberField label="Share" suffix="%" max={100} value={r.pct} onChange={(pct) => onChange(rows.map((x, j) => (j === i ? { ...x, pct } : x)))} className="w-28" />
          <RemoveButton label={`Remove milestone ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => onChange([...rows, { month: rows.length ? (rows.at(-1)!.month + 1) : 0, pct: Math.max(0, 100 - total) }])} className="flex min-h-11 items-center gap-2 text-body text-accent">
          <Plus className="size-4" aria-hidden /> Add milestone
        </button>
        {rows.length ? <span className={cn('num text-footnote', off ? 'font-medium text-negative' : 'text-label-2')}>Total {formatNumber(total, total % 1 ? 2 : 0)}%</span> : null}
      </div>
    </div>
  );
}
