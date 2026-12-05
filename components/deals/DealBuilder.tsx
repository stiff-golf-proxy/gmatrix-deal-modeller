'use client';

import { Check, ChevronUp, Copy, Plus, Star, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { addScenario, deleteScenario, modelFromEstimate, saveScenario, selectScenario } from '@/app/actions/deals';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { autoScenarioName, toEngineInput, type CatalogueProduct, type ScenarioDraft, type ScenarioType } from '@/lib/deals/scenario';
import { runScenario, type ApprovalRules, type ScenarioResult } from '@/lib/engine';
import { formatRand } from '@/lib/format';
import { reportScenario, type ChangedDetail } from '@/components/advisor/events';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { resolveDraft } from '@/lib/deals/worksheet';
import { CostSheetView } from './worksheet/CostSheetView';
import { headline, ResultsPanel } from './ResultsPanel';
import { ScenarioInputs } from './ScenarioInputs';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function compute(d: ScenarioDraft | undefined): { result: ScenarioResult | null; error: string | null } {
  if (!d) return { result: null, error: null };
  if (d.lines.length === 0 && d.services.length === 0) return { result: null, error: 'Add hardware or a service to see results.' };
  try {
    return { result: runScenario(toEngineInput(d)), error: null };
  } catch (e) {
    return { result: null, error: e instanceof Error ? e.message : 'These inputs can’t be calculated.' };
  }
}

export function DealBuilder({
  dealId,
  initial,
  initialSelectedId,
  catalogue,
  rules,
  editable,
  onSaveStateChange,
  onVersioned,
}: {
  dealId: string;
  initial: ScenarioDraft[];
  initialSelectedId: string;
  catalogue: CatalogueProduct[];
  rules: ApprovalRules;
  editable: boolean;
  onSaveStateChange?: (s: SaveState, message?: string) => void;
  onVersioned?: (version: number) => void;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState(initial);
  const [activeId, setActiveId] = useState(initialSelectedId);
  const [selectedId, setSelectedId] = useState(initialSelectedId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [view, setView] = useState<'inputs' | 'sheet'>('inputs');
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(new Map<string, ScenarioDraft>());

  const [highlight, setHighlight] = useState<string[]>([]);

  // Follow the server when the advisor (or Undo) changes this deal: take the fresh scenarios unless
  // the user has unsaved edits in flight, and move to a scenario the advisor just added.
  useEffect(() => {
    if (latest.current.size) return;
    setDrafts((cur) => {
      const added = initial.filter((d) => !cur.some((c) => c.id === d.id));
      if (added.length && cur.length) setActiveId(added.at(-1)!.id);
      else if (!initial.some((d) => d.id === activeId) && initial[0]) setActiveId(initialSelectedId || initial[0].id);
      return initial;
    });
    setSelectedId(initialSelectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, initialSelectedId]);

  useEffect(() => {
    const onChanged = (e: Event) => {
      const d = (e as CustomEvent<ChangedDetail>).detail;
      if (d.dealId !== dealId) return;
      setHighlight(d.areas);
      setTimeout(() => setHighlight([]), 2600);
    };
    window.addEventListener('advisor:changed', onChanged);
    return () => window.removeEventListener('advisor:changed', onChanged);
  }, [dealId]);

  useEffect(() => {
    reportScenario(activeId);
    return () => {
      reportScenario(null);
    };
  }, [activeId]);

  const active = drafts.find((d) => d.id === activeId) ?? drafts[0];
  const { result, error } = useMemo(() => compute(active), [active]);

  // ── Autosave: debounce per scenario; the server re-validates and recomputes authoritative results.
  const flush = useCallback(
    async (id: string) => {
      const d = latest.current.get(id);
      if (!d) return;
      latest.current.delete(id);
      onSaveStateChange?.('saving');
      const r = await saveScenario(dealId, d);
      onSaveStateChange?.(r.ok ? 'saved' : 'error', r.ok ? undefined : r.error);
      if (r.ok && r.data?.versioned) onVersioned?.(r.data.version);
    },
    [dealId, onSaveStateChange, onVersioned],
  );

  useEffect(() => {
    const t = timers.current;
    const onUnload = (e: BeforeUnloadEvent) => {
      if (latest.current.size) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      for (const [id, timer] of t) {
        clearTimeout(timer);
        void flush(id);
      }
    };
  }, [flush]);

  const update = useCallback(
    (patch: Partial<ScenarioDraft> | ((d: ScenarioDraft) => Partial<ScenarioDraft>)) => {
      if (!editable) return;
      setDrafts((all) =>
        all.map((d) => {
          if (d.id !== activeId) return d;
          // Re-apply the worksheet rules (drivers, FX, margin pricing) so every figure follows the change.
          const next = resolveDraft({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) });
          if (next.autoName) next.name = autoScenarioName(next);
          latest.current.set(next.id, next);
          const existing = timers.current.get(next.id);
          if (existing) clearTimeout(existing);
          timers.current.set(
            next.id,
            setTimeout(() => {
              timers.current.delete(next.id);
              void flush(next.id);
            }, 700),
          );
          return next;
        }),
      );
      onSaveStateChange?.('idle');
    },
    [activeId, editable, flush, onSaveStateChange],
  );

  const run = (fn: () => Promise<void>) => start(fn);

  const add = (type: ScenarioType, duplicate = false) =>
    run(async () => {
      setMenuOpen(false);
      // Make sure the source scenario's latest edits are saved first.
      const t = timers.current.get(activeId);
      if (t) {
        clearTimeout(t);
        timers.current.delete(activeId);
        await flush(activeId);
      }
      const r = await addScenario(dealId, { type, fromScenarioId: activeId, duplicate });
      if (!r.ok) return setNotice(r.error);
      setDrafts((all) => [...all, r.data!.draft]);
      setActiveId(r.data!.draft.id);
      setNotice(null);
    });

  const remove = (id: string) =>
    run(async () => {
      const r = await deleteScenario(dealId, id);
      if (!r.ok) return setNotice(r.error);
      timers.current.delete(id);
      latest.current.delete(id);
      setDrafts((all) => {
        const rest = all.filter((d) => d.id !== id);
        if (activeId === id) setActiveId(rest[0]!.id);
        if (selectedId === id) setSelectedId(rest[0]!.id);
        return rest;
      });
      router.refresh();
    });

  const choose = (id: string) =>
    run(async () => {
      const r = await selectScenario(dealId, id);
      if (!r.ok) return setNotice(r.error);
      setSelectedId(id);
    });

  const h = result ? headline(result) : null;

  if (drafts.length === 0) {
    return (
      <div className="rounded-[var(--radius-card)] bg-surface p-8 text-center shadow-card">
        <h2 className="text-title-3 font-semibold">Not modelled yet</h2>
        <p className="mx-auto mt-1.5 max-w-md text-subhead text-label-2">This opportunity only has estimates. Model it to see margin, cash flow and approval status — the estimates become a first rental scenario you can change.</p>
        {notice ? <p role="alert" className="mt-3 text-subhead text-negative">{notice}</p> : null}
        {editable ? (
          <Button
            className="mt-5"
            loading={pending}
            onClick={() =>
              run(async () => {
                const r = await modelFromEstimate(dealId);
                if (!r.ok) return setNotice(r.error);
                setDrafts([r.data!.draft]);
                setActiveId(r.data!.draft.id);
                setSelectedId(r.data!.draft.id);
                router.refresh();
              })
            }
          >
            Model this deal
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="pb-24 lg:pb-0">
      {/* Scenario tabs */}
      <div className="mb-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Scenarios">
        {drafts.map((d) => (
          <button
            key={d.id}
            role="tab"
            aria-selected={d.id === activeId}
            onClick={() => setActiveId(d.id)}
            className={cn(
              'flex min-h-11 items-center gap-1.5 rounded-full px-4 text-subhead font-medium transition-colors',
              d.id === activeId ? 'bg-label text-bg' : 'bg-surface text-label shadow-card hover:bg-surface-2',
            )}
          >
            {d.id === selectedId ? <Star className="size-3.5 fill-current" aria-label="Selected for proposal" /> : null}
            {d.name}
          </button>
        ))}
        {editable ? (
          <div className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} disabled={pending} className="flex min-h-11 items-center gap-1.5 rounded-full px-4 text-subhead font-medium text-accent hover:bg-accent-soft">
              <Plus className="size-4" aria-hidden /> Scenario
            </button>
            {menuOpen ? (
              <div role="menu" className="absolute left-0 top-12 z-30 w-60 overflow-hidden rounded-[var(--radius-control)] bg-surface shadow-sheet">
                {(
                  [
                    ['RENTAL', 'New rental'],
                    ['SALE', 'New sale'],
                    ['CUSTOM', 'New custom schedule'],
                  ] as const
                ).map(([t, label]) => (
                  <button key={t} role="menuitem" onClick={() => add(t)} className="flex min-h-11 w-full items-center px-4 text-left text-body hover:bg-surface-2">
                    {label}
                  </button>
                ))}
                <button role="menuitem" onClick={() => add(active!.type, true)} className="flex min-h-11 w-full items-center gap-2 border-t border-separator px-4 text-left text-body hover:bg-surface-2">
                  <Copy className="size-4 text-label-2" aria-hidden /> Duplicate “{active?.name}”
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {notice ? (
        <p role="alert" className="mb-4 rounded-[var(--radius-control)] bg-negative-soft px-4 py-2.5 text-subhead text-negative">
          {notice}
        </p>
      ) : null}

      <div className={cn('grid gap-8', view === 'inputs' && 'lg:grid-cols-[minmax(0,1fr)_340px]')}>
        <div className="min-w-0">
          <SegmentedControl
            label="View"
            value={view}
            onChange={setView}
            segments={[
              { value: 'inputs', label: 'Inputs' },
              { value: 'sheet', label: 'Cost & margin' },
            ]}
            className="mb-6 w-full sm:w-auto"
          />
          {active && view === 'inputs' ? <ScenarioInputs draft={active} update={update} catalogue={catalogue} editable={editable} highlight={highlight} /> : null}
          {active && view === 'sheet' ? <CostSheetView d={active} update={update} editable={editable} /> : null}
          {editable && active ? (
            <div className="mt-8 flex flex-wrap gap-2">
              {active.id !== selectedId ? (
                <Button variant="secondary" onClick={() => choose(active.id)} disabled={pending}>
                  <Check className="size-4" aria-hidden /> Use this scenario for the proposal
                </Button>
              ) : (
                <span className="inline-flex min-h-11 items-center gap-1.5 px-1 text-subhead text-label-2">
                  <Star className="size-4 fill-current" aria-hidden /> This scenario drives the pipeline and proposal
                </span>
              )}
              {drafts.length > 1 ? (
                <Button variant="plain" className="text-negative hover:bg-negative-soft" onClick={() => remove(active.id)} disabled={pending}>
                  <Trash2 className="size-4" aria-hidden /> Remove scenario
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Desktop and iPad landscape: results pinned beside the inputs. */}
        <div className={cn('hidden', view === 'inputs' && 'lg:block')}>
          <div className={cn('sticky top-28 rounded-[var(--radius-card)] ring-2 ring-transparent transition-[box-shadow,--tw-ring-color] duration-700', highlight.includes('results') && 'ring-accent')}>
            <ResultsPanel result={result} error={error} rules={rules} />
          </div>
        </div>
      </div>

      {/* iPad portrait and phones: a results bar that expands into a sheet (design decision 3). */}
      <button
        type="button"
        onClick={() => setResultsOpen(true)}
        className="glass fixed inset-x-0 bottom-14 z-30 flex items-center gap-4 border-t border-separator px-4 py-3 text-left md:bottom-0 md:left-64 lg:hidden"
        aria-label="Show results"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-caption text-label-2">{h?.label ?? 'Results'}</span>
          <span className="num block text-headline font-semibold">{h?.value ?? '—'}</span>
        </span>
        <span className="text-right">
          <span className="block text-caption text-label-2">Peak cash need</span>
          <span className="num block text-headline font-semibold">{result ? formatRand(result.peakCashRequirement) : '—'}</span>
        </span>
        <ChevronUp className="size-5 text-label-2" aria-hidden />
      </button>
      <Sheet open={resultsOpen} onClose={() => setResultsOpen(false)} title={active?.name ?? 'Results'} subtitle="Live results · excl. VAT">
        <ResultsPanel result={result} error={error} rules={rules} className="shadow-none" />
      </Sheet>
    </div>
  );
}
