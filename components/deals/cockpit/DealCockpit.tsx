'use client';

import { Copy, Plus, Table2, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { addScenario, deleteScenario, modelFromEstimate, saveScenario, selectScenario } from '@/app/actions/deals';
import { reportScenario, type ChangedDetail } from '@/components/advisor/events';
import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { applyEdit, defaultStructure, pickPair, type Patch, type Structure } from '@/lib/deals/cockpit';
import { toEngineInput, type CatalogueProduct, type ScenarioDraft, type ScenarioType } from '@/lib/deals/scenario';
import { applySensitivity, NO_SENSITIVITY, seriesColours, type Sensitivity } from '@/lib/deals/sensitivity';
import { runScenario, type ApprovalRules, type ScenarioResult } from '@/lib/engine';
import { CostSheetView } from '../worksheet/CostSheetView';
import { AdvancedDetails } from './AdvancedDetails';
import { CockpitControls } from './CockpitControls';
import { CockpitResults, ResultsSummaryBar, type CardData } from './CockpitResults';
import { DealOptions } from './DealOptions';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function compute(d: ScenarioDraft | null | undefined): { result: ScenarioResult | null; error: string | null } {
  if (!d) return { result: null, error: null };
  if (d.lines.length === 0 && d.services.length === 0) return { result: null, error: 'Add hardware or a service to see results.' };
  try {
    return { result: runScenario(toEngineInput(d)), error: null };
  } catch (e) {
    return { result: null, error: e instanceof Error ? e.message : 'These inputs can’t be calculated.' };
  }
}

const TYPE_LABEL: Record<ScenarioType, string> = { SALE: 'Sale', RENTAL: 'Rental', CUSTOM: 'Custom' };

/**
 * The Deal Cockpit: structure, controls and live results on one screen (docs/decisions.md, Dec 2026).
 * Sale and rental are two linked scenarios; shared inputs are edited once. Every move recomputes on
 * the client (throttled to animation frames); edits autosave per scenario after 700 ms and the server
 * re-validates and recomputes the stored results.
 */
export function DealCockpit({
  dealId,
  initial,
  initialSelectedId,
  catalogue,
  rules,
  editable,
  onSaveStateChange,
  onVersioned,
  hasProgramme = false,
}: {
  dealId: string;
  initial: ScenarioDraft[];
  initialSelectedId: string;
  catalogue: CatalogueProduct[];
  rules: ApprovalRules;
  editable: boolean;
  onSaveStateChange?: (s: SaveState, message?: string) => void;
  onVersioned?: (version: number) => void;
  /** The deal already has an opportunity model (imported deals); the empty state says so. */
  hasProgramme?: boolean;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState(initial);
  const [selectedId, setSelectedId] = useState(initialSelectedId);
  const [structure, setStructure] = useState<Structure>(() => defaultStructure(initial, initialSelectedId));
  // Which scenario fills each slot when the deal has more than one of a type.
  const [slots, setSlots] = useState<Partial<Record<ScenarioType, string>>>({});
  const [advancedFor, setAdvancedFor] = useState<'SALE' | 'RENTAL'>('RENTAL');
  const [showSheet, setShowSheet] = useState(false);
  const [stress, setStress] = useState<{ on: boolean; values: Sensitivity }>({ on: false, values: NO_SENSITIVITY });
  const [highlight, setHighlight] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(new Map<string, ScenarioDraft>());

  // Follow the server when the advisor (or Undo) changes the deal, unless edits are in flight.
  useEffect(() => {
    if (latest.current.size) return;
    setDrafts(initial);
    setSelectedId(initialSelectedId);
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

  // ── The scenarios on screen ──
  const pair = useMemo(() => {
    const p = pickPair(drafts, selectedId);
    const slot = (t: ScenarioType, fallback: ScenarioDraft | null) => drafts.find((d) => d.id === slots[t] && d.type === t) ?? fallback;
    return { sale: slot('SALE', p.sale), rental: slot('RENTAL', p.rental), custom: slot('CUSTOM', p.custom) };
  }, [drafts, selectedId, slots]);
  const shown = useMemo(() => {
    const list = structure === 'BOTH' ? [pair.sale, pair.rental] : structure === 'SALE' ? [pair.sale] : structure === 'RENTAL' ? [pair.rental] : [pair.custom];
    return list.filter((d): d is ScenarioDraft => !!d);
  }, [structure, pair]);
  const partnerOf = (id: string) => (structure === 'BOTH' && pair.sale && pair.rental ? (id === pair.sale.id ? pair.rental.id : id === pair.rental.id ? pair.sale.id : null) : null);

  // The advisor talks about the scenario in focus.
  const focusId = shown.find((d) => d.id === selectedId)?.id ?? shown[0]?.id ?? null;
  useEffect(() => {
    reportScenario(focusId);
    return () => {
      reportScenario(null);
    };
  }, [focusId]);

  // ── Autosave: debounce per scenario; the server re-validates and recomputes authoritative results. ──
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
  const schedule = useCallback(
    (d: ScenarioDraft) => {
      latest.current.set(d.id, d);
      const existing = timers.current.get(d.id);
      if (existing) clearTimeout(existing);
      timers.current.set(
        d.id,
        setTimeout(() => {
          timers.current.delete(d.id);
          void flush(d.id);
        }, 700),
      );
    },
    [flush],
  );
  const flushNow = useCallback(
    async (id: string) => {
      const t = timers.current.get(id);
      if (!t) return;
      clearTimeout(t);
      timers.current.delete(id);
      await flush(id);
    },
    [flush],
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

  // ── Edits, batched to one recompute per animation frame (a dragged slider fires many events). ──
  const queue = useRef<{ id: string; patch: Patch; partner: string | null }[]>([]);
  const frame = useRef<number | null>(null);
  const drain = useCallback(() => {
    frame.current = null;
    const edits = queue.current;
    queue.current = [];
    if (!edits.length) return;
    setDrafts((all) => {
      let cur = all;
      const changed = new Set<string>();
      for (const e of edits) {
        const r = applyEdit(cur, e.id, e.patch, e.partner);
        cur = r.drafts;
        r.changed.forEach((id) => changed.add(id));
      }
      for (const id of changed) {
        const d = cur.find((x) => x.id === id);
        if (d) schedule(d);
      }
      return cur;
    });
    onSaveStateChange?.('idle');
  }, [schedule, onSaveStateChange]);
  useEffect(() => () => (frame.current !== null ? cancelAnimationFrame(frame.current) : undefined), []);

  const enqueue = useCallback(
    (id: string, patch: Patch, partner: string | null) => {
      if (!editable) return;
      queue.current.push({ id, patch, partner });
      if (frame.current === null) frame.current = requestAnimationFrame(drain);
    },
    [editable, drain],
  );
  /** One scenario; in Both, its partner follows any shared input it touched. */
  const updateOne = (id: string, patch: Patch) => enqueue(id, patch, partnerOf(id));
  /** Every scenario on screen gets the same change (quantity, term, installation, escalation). */
  const updateShown = (patch: Patch) => shown.forEach((d) => enqueue(d.id, patch, null));

  // ── Structure: create the missing sale or rental from the one we have. ──
  const ensure = async (type: 'SALE' | 'RENTAL'): Promise<boolean> => {
    if (drafts.some((d) => d.type === type)) return true;
    const from = pair.rental ?? pair.sale ?? pair.custom ?? drafts[0];
    if (from) await flushNow(from.id);
    const r = await addScenario(dealId, { type, fromScenarioId: from?.id });
    if (!r.ok) {
      setNotice(r.error);
      return false;
    }
    setDrafts((all) => [...all, r.data!.draft]);
    return true;
  };
  const pickStructure = (s: Structure) =>
    start(async () => {
      setNotice(null);
      if (s === 'SALE' || s === 'BOTH') if (!(await ensure('SALE'))) return;
      if (s === 'RENTAL' || s === 'BOTH') if (!(await ensure('RENTAL'))) return;
      setStructure(s);
      if (s === 'SALE' || s === 'RENTAL') setAdvancedFor(s);
    });
  const canPick: Record<Structure, boolean> = {
    SALE: editable || !!pair.sale,
    RENTAL: editable || !!pair.rental,
    BOTH: editable || (!!pair.sale && !!pair.rental),
    CUSTOM: !!pair.custom,
  };

  const choose = (id: string) =>
    start(async () => {
      const r = await selectScenario(dealId, id);
      if (!r.ok) return setNotice(r.error);
      setSelectedId(id);
    });

  const addAnother = (type: ScenarioType, fromId: string | undefined, duplicate = false) =>
    start(async () => {
      if (fromId) await flushNow(fromId);
      const r = await addScenario(dealId, { type, fromScenarioId: fromId, duplicate });
      if (!r.ok) return setNotice(r.error);
      setDrafts((all) => [...all, r.data!.draft]);
      setSlots((s) => ({ ...s, [type]: r.data!.draft.id }));
      if (type === 'CUSTOM') setStructure('CUSTOM');
      setNotice(null);
    });

  const remove = (id: string) =>
    start(async () => {
      const r = await deleteScenario(dealId, id);
      if (!r.ok) return setNotice(r.error);
      timers.current.delete(id);
      latest.current.delete(id);
      const rest = drafts.filter((d) => d.id !== id);
      setDrafts(rest);
      if (selectedId === id && rest[0]) setSelectedId(rest[0].id);
      if (!rest.some((d) => d.type === 'SALE') || !rest.some((d) => d.type === 'RENTAL')) setStructure(defaultStructure(rest, rest[0]?.id ?? ''));
      router.refresh();
    });

  // ── Results (stress test applied on top, never saved). ──
  const colours = useMemo(() => {
    const c = seriesColours(shown.map((d) => d.type));
    return Object.fromEntries(shown.map((d, i) => [d.id, c[i]!]));
  }, [shown]);
  const stressed = stress.on && (stress.values.quantityPct !== 0 || stress.values.monthlyFeePct !== 0 || stress.values.costPct !== 0);
  const cards: CardData[] = useMemo(
    () =>
      shown.map((d) => {
        const base = compute(d);
        const live = stressed ? compute(applySensitivity(d, stress.values)) : base;
        return { draft: d, colour: colours[d.id] ?? 'var(--accent)', result: live.result, base: base.result, error: live.error };
      }),
    [shown, colours, stress.values, stressed],
  );

  const hl = (...areas: string[]) => areas.some((a) => highlight.includes(a));
  const advancedDraft = structure === 'BOTH' ? (advancedFor === 'SALE' ? pair.sale : pair.rental) : shown[0];

  if (drafts.length === 0) {
    return (
      <div className="rounded-[var(--radius-card)] bg-surface p-8 text-center shadow-card">
        <h2 className="text-title-3 font-semibold">{hasProgramme ? 'No quote yet' : 'Not modelled yet'}</h2>
        <p className="mx-auto mt-1.5 max-w-md text-subhead text-label-2">
          {hasProgramme
            ? 'This deal has an opportunity model but no sale or rental quote. Start one to open the Deal Cockpit: compare sale and rental, see the return and submit for approval. The opportunity model stays as it is.'
            : 'This opportunity only has estimates. Model it to see margin, cash flow and approval status — the estimates become a first rental you can change.'}
        </p>
        {notice ? (
          <p role="alert" className="mt-3 text-subhead text-negative">
            {notice}
          </p>
        ) : null}
        {editable ? (
          <Button
            className="mt-5"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await modelFromEstimate(dealId);
                if (!r.ok) return setNotice(r.error);
                setDrafts([r.data!.draft]);
                setSelectedId(r.data!.draft.id);
                setStructure(r.data!.draft.type);
                router.refresh();
              })
            }
          >
            {hasProgramme ? 'Start a quote' : 'Model this deal'}
          </Button>
        ) : null}
      </div>
    );
  }

  const byType = (t: ScenarioType) => drafts.filter((d) => d.type === t);
  const optionRows = drafts.map((d) => ({ draft: d, result: compute(d).result }));
  /** Put an option in the comparison: fill its slot and widen the structure to include its type. */
  const showOption = (d: ScenarioDraft) => {
    setSlots((s) => ({ ...s, [d.type]: d.id }));
    if (d.type === 'CUSTOM') setStructure('CUSTOM');
    else if (structure === 'CUSTOM') setStructure(d.type);
    else if (structure !== 'BOTH' && structure !== d.type) setStructure('BOTH');
    if (d.type !== 'CUSTOM') setAdvancedFor(d.type);
  };

  return (
    <div>
      {notice ? (
        <p role="alert" className="mb-4 rounded-[var(--radius-control)] bg-negative-soft px-4 py-2.5 text-subhead text-negative">
          {notice}
        </p>
      ) : null}

      <DealOptions rows={optionRows} shownIds={shown.map((d) => d.id)} selectedId={selectedId} editable={editable} busy={pending} onShow={showOption} onStar={choose} onDuplicate={(d) => addAnother(d.type, d.id, true)} />

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
        {/* Controls */}
        <div className="min-w-0 space-y-4">
          <CockpitControls
            structure={structure}
            onStructure={pickStructure}
            canPick={canPick}
            sale={pair.sale}
            rental={pair.rental}
            custom={pair.custom}
            editable={editable}
            busy={pending}
            hl={hl}
            updateShown={updateShown}
            updateOne={updateOne}
          />

          <div className={cn('rounded-[var(--radius-card)] bg-surface px-4 shadow-card ring-2 ring-transparent transition-[box-shadow,--tw-ring-color] duration-700', hl('costs', 'custom', 'rollout', 'services', 'pricing') && 'ring-accent')}>
            <Disclosure label="Advanced" summary="Hardware lines, costs, payment terms, rollout, cost sheet">
              <div className="space-y-5 pb-3">
                {structure === 'BOTH' && pair.sale && pair.rental ? (
                  <div className="space-y-1">
                    <SegmentedControl
                      label="Details for"
                      value={advancedFor}
                      onChange={setAdvancedFor}
                      segments={[
                        { value: 'RENTAL', label: 'Rental' },
                        { value: 'SALE', label: 'Sale' },
                      ]}
                      className="w-full"
                    />
                    <p className="px-1 text-caption text-label-2">Hardware lines, quantities, costs, installation and sizing apply to both.</p>
                  </div>
                ) : null}

                <ScenarioManager
                  drafts={drafts}
                  byType={byType}
                  shownIds={shown.map((d) => d.id)}
                  editable={editable}
                  busy={pending}
                  onShow={(d) => {
                    setSlots((s) => ({ ...s, [d.type]: d.id }));
                    if (d.type === 'CUSTOM') setStructure('CUSTOM');
                  }}
                  onAdd={(t) => addAnother(t, advancedDraft?.id)}
                  onDuplicate={(d) => addAnother(d.type, d.id, true)}
                  onRemove={remove}
                />

                {advancedDraft ? <AdvancedDetails draft={advancedDraft} update={(p) => updateOne(advancedDraft.id, p)} catalogue={catalogue} editable={editable} highlight={highlight} /> : null}

                {advancedDraft ? (
                  <Button variant="secondary" className="w-full" aria-expanded={showSheet} onClick={() => setShowSheet((v) => !v)}>
                    <Table2 className="size-4" aria-hidden /> {showSheet ? 'Hide' : 'Show'} the cost and margin sheet
                  </Button>
                ) : null}
              </div>
            </Disclosure>
          </div>
        </div>

        {/* Narrow screens: the headline numbers stay pinned while the controls scroll above. */}
        <ResultsSummaryBar cards={cards} />

        {/* Results */}
        <div className="min-w-0 lg:sticky lg:top-44 lg:max-h-[calc(100dvh-12rem)] lg:self-start lg:overflow-y-auto lg:pb-2">
          <CockpitResults cards={cards} rules={rules} selectedId={selectedId} editable={editable} onStar={choose} stress={stress} onStress={setStress} flash={hl('results')} />
        </div>
      </div>

      {showSheet && advancedDraft ? (
        <section className="mt-8" aria-label="Cost and margin sheet">
          <h2 className="mb-3 text-title-3 font-semibold">Cost and margin · {advancedDraft.name}</h2>
          <CostSheetView d={advancedDraft} update={(p) => updateOne(advancedDraft.id, p)} editable={editable} />
        </section>
      ) : null}
    </div>
  );
}

function ScenarioManager({
  drafts,
  byType,
  shownIds,
  editable,
  busy,
  onShow,
  onAdd,
  onDuplicate,
  onRemove,
}: {
  drafts: ScenarioDraft[];
  byType: (t: ScenarioType) => ScenarioDraft[];
  shownIds: string[];
  editable: boolean;
  busy: boolean;
  onShow: (d: ScenarioDraft) => void;
  onAdd: (t: ScenarioType) => void;
  onDuplicate: (d: ScenarioDraft) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      <h3 className="px-1 text-footnote font-semibold text-label-2">Scenarios on this deal</h3>
      <ul className="divide-y divide-separator overflow-hidden rounded-[var(--radius-control)] bg-surface-2">
        {drafts.map((d) => {
          const on = shownIds.includes(d.id);
          const several = byType(d.type).length > 1;
          return (
            <li key={d.id} className="flex min-h-11 items-center gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-subhead font-medium">{d.name}</span>
                <span className="text-caption text-label-2">
                  {TYPE_LABEL[d.type]}
                  {on ? ' · on screen' : ''}
                </span>
              </span>
              {!on && (several || d.type === 'CUSTOM') ? (
                <Button variant="plain" className="min-h-9 px-2 text-footnote" onClick={() => onShow(d)}>
                  Show
                </Button>
              ) : null}
              {editable ? (
                <>
                  <button type="button" disabled={busy} onClick={() => onDuplicate(d)} aria-label={`Duplicate ${d.name}`} className="flex size-9 items-center justify-center rounded-full text-label-2 hover:bg-surface">
                    <Copy className="size-4" aria-hidden />
                  </button>
                  {drafts.length > 1 ? (
                    <button type="button" disabled={busy} onClick={() => onRemove(d.id)} aria-label={`Remove ${d.name}`} className="flex size-9 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative">
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  ) : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {editable && !byType('CUSTOM').length ? (
        <button type="button" disabled={busy} onClick={() => onAdd('CUSTOM')} className="flex min-h-11 items-center gap-2 px-1 text-subhead text-accent">
          <Plus className="size-4" aria-hidden /> Add a custom payment schedule
        </button>
      ) : null}
    </div>
  );
}
