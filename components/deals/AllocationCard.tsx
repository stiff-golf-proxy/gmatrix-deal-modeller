'use client';

import { ChevronRight, PieChart, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { saveAllocation } from '@/app/actions/segments';
import { NumberField } from '@/components/ui/NumberField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { describeAllocation, SCOPE_LABEL, type Allocation, type Pillar, type Scope } from '@/lib/strategy/segments';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Where a deal sits in the strategy: Regional across the pillars and sub-sets, or International across
 * countries, in percentages up to 100. Collapsed to one line until opened; autosaves.
 */
export function AllocationCard({ dealId, initial, pillars, countries, editable, onSaveStateChange }: { dealId: string; initial: Allocation | null; pillars: Pillar[]; countries: { code: string; name: string; market: boolean }[]; editable: boolean; onSaveStateChange?: (s: SaveState, message?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>(initial?.scope ?? 'REGIONAL');
  // One draft per scope, so switching back and forth doesn't lose what was typed.
  const [lines, setLines] = useState<Record<Scope, Allocation['lines']>>({ REGIONAL: initial?.scope === 'REGIONAL' ? initial.lines : [], INTERNATIONAL: initial?.scope === 'INTERNATIONAL' ? initial.lines : [] });
  const [saved, setSaved] = useState<Allocation | null>(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of pillars) {
      m.set(p.id, p.name);
      for (const s of p.subsets) m.set(s.id, `${p.name} › ${s.name}`);
    }
    for (const c of countries) m.set(c.code, c.name);
    return m;
  }, [pillars, countries]);

  const current = lines[scope];
  const total = round(current.reduce((t, l) => t + l.pct, 0));
  const over = total > 100;

  const commit = (nextScope: Scope, next: Allocation['lines']) => {
    if (!editable) return;
    if (timer.current) clearTimeout(timer.current);
    const sum = next.reduce((t, l) => t + l.pct, 0);
    if (sum > 100.0001) return;
    timer.current = setTimeout(async () => {
      const alloc: Allocation | null = next.some((l) => l.pct > 0) ? { scope: nextScope, lines: next.filter((l) => l.pct > 0) } : null;
      onSaveStateChange?.('saving');
      const r = await saveAllocation(dealId, alloc);
      onSaveStateChange?.(r.ok ? 'saved' : 'error', r.ok ? undefined : r.error);
      if (r.ok) setSaved(alloc);
    }, 600);
  };
  const setPct = (key: string, pct: number) => {
    const next = current.some((l) => l.key === key) ? current.map((l) => (l.key === key ? { ...l, pct } : l)) : [...current, { key, pct }];
    setLines((ls) => ({ ...ls, [scope]: next }));
    commit(scope, next);
  };
  const remove = (key: string) => {
    const next = current.filter((l) => l.key !== key);
    setLines((ls) => ({ ...ls, [scope]: next }));
    commit(scope, next);
  };
  const switchScope = (s: Scope) => {
    setScope(s);
    commit(s, lines[s]);
  };
  const pctOf = (key: string) => current.find((l) => l.key === key)?.pct ?? 0;
  const remaining = round(100 - total);

  return (
    <section aria-label="Strategy allocation" className="mb-6 rounded-[var(--radius-card)] bg-surface shadow-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left">
        <PieChart className="size-5 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-subhead font-semibold">Strategy allocation</span>
          <span className={cn('block truncate text-footnote', saved?.lines.length ? 'text-label-2' : 'text-caution')}>{describeAllocation(saved, (k) => names.get(k) ?? 'Archived')}</span>
        </span>
        <ChevronRight className={cn('size-5 shrink-0 text-label-3 transition-transform', open && 'rotate-90')} aria-hidden />
      </button>

      {open ? (
        <div className="space-y-4 border-t border-separator px-4 pb-4 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl label="Scope" value={scope} onChange={switchScope} disabled={!editable} segments={(['REGIONAL', 'INTERNATIONAL'] as const).map((s) => ({ value: s, label: SCOPE_LABEL[s] }))} />
            <div className="min-w-48 flex-1">
              <div className="flex h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div className={cn('h-full rounded-full transition-[width] duration-300', over ? 'bg-negative' : 'bg-accent')} style={{ width: `${Math.min(100, total)}%` }} />
              </div>
              <p role="status" className={cn('num mt-1 text-footnote', over ? 'text-negative' : 'text-label-2')}>
                {over ? `${total}% — take ${round(total - 100)}% off to save` : remaining > 0 ? `${total}% allocated · ${remaining}% left` : '100% allocated'}
              </p>
            </div>
          </div>

          {scope === 'REGIONAL' ? (
            <div className="grid gap-x-6 gap-y-1 md:grid-cols-2">
              {pillars.map((p) => (
                <div key={p.id} className="py-1">
                  <PctRow label={p.name} strong value={pctOf(p.id)} editable={editable} remaining={remaining} onChange={(n) => setPct(p.id, n)} />
                  {p.subsets.map((s) => (
                    <PctRow key={s.id} label={s.name} indent value={pctOf(s.id)} editable={editable} remaining={remaining} onChange={(n) => setPct(s.id, n)} />
                  ))}
                </div>
              ))}
              {pillars.length === 0 ? <p className="text-subhead text-label-2">No pillars yet. Add them on Strategy → Regional.</p> : null}
            </div>
          ) : (
            <International lines={current} names={names} countries={countries} editable={editable} remaining={remaining} onPct={setPct} onRemove={remove} />
          )}
          <p className="text-caption text-label-2">Splits this deal’s pipeline value for the pipeline and strategy views. It doesn’t change the price or start a new version.</p>
        </div>
      ) : null}
    </section>
  );
}

function PctRow({ label, value, onChange, editable, remaining, strong, indent }: { label: string; value: number; onChange: (n: number) => void; editable: boolean; remaining: number; strong?: boolean; indent?: boolean }) {
  return (
    <div className={cn('flex min-h-11 items-center gap-2', indent && 'pl-5')}>
      <span className={cn('min-w-0 flex-1 text-subhead', strong ? 'font-medium' : 'text-label-2')}>{label}</span>
      {editable && value === 0 && remaining > 0 ? (
        <button type="button" onClick={() => onChange(remaining)} className="min-h-9 px-2 text-footnote font-medium text-accent" aria-label={`Put the remaining ${remaining}% on ${label}`}>
          +{remaining}%
        </button>
      ) : null}
      <NumberField label={`${label} share`} hideLabel compact suffix="%" decimals={0} max={100} value={value} onChange={onChange} disabled={!editable} className="w-24" />
    </div>
  );
}

function International({ lines, names, countries, editable, remaining, onPct, onRemove }: { lines: Allocation['lines']; names: Map<string, string>; countries: { code: string; name: string; market: boolean }[]; editable: boolean; remaining: number; onPct: (key: string, n: number) => void; onRemove: (key: string) => void }) {
  const markets = countries.filter((c) => c.market && !lines.some((l) => l.key === c.code));
  const others = countries.filter((c) => !c.market && !lines.some((l) => l.key === c.code));
  return (
    <div className="space-y-1">
      {lines.map((l) => (
        <div key={l.key} className="flex min-h-11 items-center gap-2">
          <span className="min-w-0 flex-1 text-subhead font-medium">{names.get(l.key) ?? l.key}</span>
          <NumberField label={`${names.get(l.key) ?? l.key} share`} hideLabel compact suffix="%" decimals={0} max={100} value={l.pct} onChange={(n) => onPct(l.key, n)} disabled={!editable} className="w-24" />
          {editable ? (
            <button type="button" onClick={() => onRemove(l.key)} aria-label={`Remove ${names.get(l.key) ?? l.key}`} className="flex size-10 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      ))}
      {editable ? (
        <div className="flex items-center gap-2 pt-1">
          <label htmlFor="add-country" className="sr-only">
            Add a country
          </label>
          <select
            id="add-country"
            value=""
            onChange={(e) => e.target.value && onPct(e.target.value, Math.max(0, remaining))}
            className="min-h-11 w-full max-w-sm rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-subhead"
          >
            <option value="">Add a country…</option>
            {markets.length ? (
              <optgroup label="From Markets">
                {markets.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
            <optgroup label="All countries">
              {others.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      ) : null}
      {!lines.length ? <p className="text-footnote text-label-2">Add the countries this deal is for. The first one takes the remaining share.</p> : null}
    </div>
  );
}
