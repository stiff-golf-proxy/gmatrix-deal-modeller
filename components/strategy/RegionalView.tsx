'use client';

import { Archive, ArrowDown, ArrowUp, Pencil, Plus, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition, type FormEvent } from 'react';
import { addSegment, moveSegment, setSegmentArchived, updateSegment } from '@/app/actions/segments';
import { ContributionCard } from '@/components/insights/ContributionCard';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { contributions as split } from '@/lib/insights/contributions';
import type { ContributionData } from '@/lib/insights/contributionsData';
import { segmentTree, type Pillar, type Segment } from '@/lib/strategy/segments';
import { formatRandCompact } from '@/lib/format';

/** Strategy → Regional: the pillars, their sub-sets and each one's share of the weighted pipeline. */
export function RegionalView({ segments, contributions, editable }: { segments: Segment[]; contributions: ContributionData; editable: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const pillars = useMemo(() => segmentTree(segments), [segments]);
  const archived = segments.filter((s) => s.archived);
  const byPillar = useMemo(() => new Map(split(contributions.deals, 'pillar', { weighted: true, pillars: contributions.pillars }).parts.map((p) => [p.key, p])), [contributions]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? 'Something went wrong.');
      else {
        setError(null);
        router.refresh();
      }
    });

  return (
    <div className="space-y-6">
      <ContributionCard data={contributions} initialDimension="pillar" title="Pipeline by pillar" allowed={['pillar', 'channel', 'product']} />

      {error ? (
        <p role="alert" className="rounded-[var(--radius-control)] bg-negative-soft px-4 py-2.5 text-subhead text-negative">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy={pending || undefined}>
        {pillars.map((p, i) => (
          <PillarCard key={p.id} pillar={p} first={i === 0} last={i === pillars.length - 1} part={byPillar.get(p.id)} editable={editable} run={run} />
        ))}
        {editable ? <AddPillar run={run} /> : null}
      </div>

      {archived.length ? (
        <details className="rounded-[var(--radius-card)] bg-surface px-4 py-3 shadow-card">
          <summary className="cursor-pointer text-subhead font-medium">Archived ({archived.length})</summary>
          <ul className="mt-2 divide-y divide-separator">
            {archived.map((s) => (
              <li key={s.id} className="flex min-h-11 items-center gap-3">
                <span className="min-w-0 flex-1 text-subhead">
                  {s.name}
                  {s.parentId ? <span className="text-label-2"> · sub-set of {segments.find((x) => x.id === s.parentId)?.name ?? 'a pillar'}</span> : null}
                </span>
                {editable ? (
                  <Button variant="plain" onClick={() => run(() => setSegmentArchived(s.id, false))}>
                    <RotateCcw className="size-4" aria-hidden /> Restore
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

type Run = (fn: () => Promise<{ ok: boolean; error?: string }>) => void;

function PillarCard({ pillar, first, last, part, editable, run }: { pillar: Pillar; first: boolean; last: boolean; part?: { value: number; share: number; deals: number; children: { key: string; value: number }[] }; editable: boolean; run: Run }) {
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);
  const subValue = (id: string) => part?.children.find((c) => c.key === id)?.value ?? 0;
  return (
    <article className="group/card flex flex-col rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <NameForm initial={pillar.name} label="Pillar name" onCancel={() => setRenaming(false)} onSave={(name) => (setRenaming(false), run(() => updateSegment(pillar.id, { name })))} />
          ) : (
            <h3 className="text-headline font-semibold">{pillar.name}</h3>
          )}
          <p className="num text-footnote text-label-2">{part ? `${formatRandCompact(part.value)} weighted · ${part.share > 0 && part.share < 0.005 ? '<1' : Math.round(part.share * 100)}% of the pipeline · ${part.deals} ${part.deals === 1 ? 'deal' : 'deals'}` : 'No deals allocated yet'}</p>
        </div>
        {editable && !renaming ? (
          <div className="-mr-2 -mt-1 flex shrink-0 opacity-100 sm:opacity-0 sm:group-focus-within/card:opacity-100 sm:group-hover/card:opacity-100">
            <IconButton small label={`Rename ${pillar.name}`} onClick={() => setRenaming(true)} icon={Pencil} />
            <IconButton small label={`Move ${pillar.name} up`} onClick={() => run(() => moveSegment(pillar.id, -1))} icon={ArrowUp} disabled={first} />
            <IconButton small label={`Move ${pillar.name} down`} onClick={() => run(() => moveSegment(pillar.id, 1))} icon={ArrowDown} disabled={last} />
            <IconButton small label={`Archive ${pillar.name}`} onClick={() => run(() => setSegmentArchived(pillar.id, true))} icon={Archive} />
          </div>
        ) : null}
      </header>

      <div className="mt-3 border-t border-separator pt-2">
        <div className="px-1 text-caption font-semibold uppercase tracking-wide text-label-2">Sub-sets</div>
        {pillar.subsets.length ? (
          <ul className="mt-1">
            {pillar.subsets.map((s, i) => (
              <Subset key={s.id} s={s} value={subValue(s.id)} first={i === 0} last={i === pillar.subsets.length - 1} editable={editable} run={run} />
            ))}
          </ul>
        ) : (
          <p className="px-1 py-1.5 text-footnote text-label-2">None yet. Deals can go to the pillar as a whole.</p>
        )}
        {editable ? (
          adding ? (
            <NameForm initial="" label="New sub-set" placeholder="e.g. Tower backup batteries" onCancel={() => setAdding(false)} onSave={(name) => (setAdding(false), run(() => addSegment({ name, parentId: pillar.id })))} />
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="mt-1 flex min-h-9 items-center gap-1.5 px-1 text-footnote font-medium text-accent">
              <Plus className="size-4" aria-hidden /> Add sub-set
            </button>
          )
        ) : null}
      </div>
    </article>
  );
}

function Subset({ s, value, first, last, editable, run }: { s: Segment; value: number; first: boolean; last: boolean; editable: boolean; run: Run }) {
  const [renaming, setRenaming] = useState(false);
  if (renaming) return <NameForm initial={s.name} label="Sub-set name" onCancel={() => setRenaming(false)} onSave={(name) => (setRenaming(false), run(() => updateSegment(s.id, { name })))} />;
  return (
    <li className="group flex min-h-10 items-center gap-2 rounded-[var(--radius-control)] px-1 hover:bg-surface-2">
      <span className="min-w-0 flex-1 truncate text-subhead">{s.name}</span>
      {value ? <span className="num text-footnote text-label-2">{formatRandCompact(value)}</span> : null}
      {editable ? (
        <span className="flex opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          <IconButton small label={`Rename ${s.name}`} onClick={() => setRenaming(true)} icon={Pencil} />
          <IconButton small label={`Move ${s.name} up`} onClick={() => run(() => moveSegment(s.id, -1))} icon={ArrowUp} disabled={first} />
          <IconButton small label={`Move ${s.name} down`} onClick={() => run(() => moveSegment(s.id, 1))} icon={ArrowDown} disabled={last} />
          <IconButton small label={`Archive ${s.name}`} onClick={() => run(() => setSegmentArchived(s.id, true))} icon={Archive} />
        </span>
      ) : null}
    </li>
  );
}

function AddPillar({ run }: { run: Run }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className={cn('flex min-h-40 flex-col justify-center rounded-[var(--radius-card)] border-2 border-dashed border-separator-strong p-4', adding && 'border-solid bg-surface')}>
      {adding ? (
        <NameForm initial="" label="New pillar" placeholder="e.g. Mining" onCancel={() => setAdding(false)} onSave={(name) => (setAdding(false), run(() => addSegment({ name })))} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="flex min-h-11 flex-col items-center gap-1 text-subhead font-medium text-accent">
          <Plus className="size-6" aria-hidden />
          Add a pillar
          <span className="text-caption font-normal text-label-2">A new category for the regional business</span>
        </button>
      )}
    </div>
  );
}

function NameForm({ initial, label, placeholder, onSave, onCancel }: { initial: string; label: string; placeholder?: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (v.trim().length >= 2) onSave(v.trim());
  };
  return (
    <form onSubmit={submit} className="flex items-center gap-2 py-1">
      <label className="sr-only" htmlFor={`name-${label}`}>
        {label}
      </label>
      <input
        id={`name-${label}`}
        autoFocus
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        className="min-h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-subhead outline-none focus:border-accent"
      />
      <Button type="submit" disabled={v.trim().length < 2}>
        Save
      </Button>
      <Button type="button" variant="plain" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}

function IconButton({ label, onClick, icon: Icon, disabled, small }: { label: string; onClick: () => void; icon: typeof Pencil; disabled?: boolean; small?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cn('flex items-center justify-center rounded-full text-label-2 hover:bg-surface-2 hover:text-label disabled:opacity-30', small ? 'size-8' : 'size-10')}>
      <Icon className={small ? 'size-3.5' : 'size-4'} aria-hidden />
    </button>
  );
}
