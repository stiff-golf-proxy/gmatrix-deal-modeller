'use client';

import { AlertTriangle, Network, Plus, Trash2, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { deleteStructureEntity, loadStartingStructure, saveStructureEntity } from '@/app/actions/strategy';
import { FormError } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { cn } from '@/components/ui/cn';
import { ENTITY_KINDS, JURISDICTIONS, relatedParties, STATUSES, structureProblems, STRUCTURE_SOURCE, ultimateOwners, UNALLOCATED, type Entity, type EntityKind, type Holding, type StructureStatus } from '@/lib/strategy/ownership';
import { KIND_COLOUR, OwnershipChart } from './OwnershipChart';

const selectCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';
const fmtPct = (n: number) => `${Number(n.toFixed(2))}%`;

export function StructureView({ entities, holdings, editable }: { entities: Entity[]; holdings: Holding[]; editable: boolean }) {
  const [view, setView] = useState<'all' | 'existing'>('all');
  const [editing, setEditing] = useState<Entity | 'new' | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const shown = useMemo(() => {
    if (view === 'all') return { entities, holdings };
    const es = entities.filter((e) => e.status === 'EXISTING');
    const ids = new Set(es.map((e) => e.id));
    return { entities: es, holdings: holdings.filter((h) => h.status === 'EXISTING' && ids.has(h.holderId) && ids.has(h.heldId)) };
  }, [view, entities, holdings]);
  const names = new Map(entities.map((e) => [e.id, e.name]));
  const name = (id: string) => (id === UNALLOCATED ? 'Not recorded yet' : (names.get(id) ?? '?'));
  const problems = structureProblems(entities, holdings);
  const owned = shown.entities.filter((e) => shown.holdings.some((h) => h.heldId === e.id));
  const related = relatedParties(shown.entities, shown.holdings);
  const gaps = shown.entities.filter((e) => {
    const total = shown.holdings.filter((h) => h.heldId === e.id).reduce((s, h) => s + h.pct, 0);
    return total > 0 && total < 99.995;
  });

  if (entities.length === 0) {
    return (
      <>
        <EmptyState
          icon={Network}
          title="No group structure yet"
          message="Record the companies, JVs, trusts and partners, and who owns what. Start from the signed shareholders agreement (G Matrix Systems: V-Matrix 50%, GGG 50%) plus crAIg, the Fidelity and Harambe JVs and the new Mauritius company, and edit from there."
          action={
            editable ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  loading={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await loadStartingStructure();
                      if (!r.ok) return setError(r.error);
                      router.refresh();
                    })
                  }
                >
                  Start from the shareholders agreement
                </Button>
                <Button variant="secondary" onClick={() => setEditing('new')}>
                  Add an entity
                </Button>
              </div>
            ) : undefined
          }
        />
        <FormError>{error}</FormError>
        <EntitySheet entity={editing} entities={entities} holdings={holdings} onClose={() => setEditing(null)} />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl
          label="What to show"
          value={view}
          onChange={setView}
          segments={[
            { value: 'all', label: 'In place and proposed' },
            { value: 'existing', label: 'In place only' },
          ]}
        />
        {editable ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              loading={pending}
              onClick={() => {
                if (!window.confirm('Replace the whole structure with the one from the signed shareholders agreement? Your edits here will be lost (the audit log keeps a copy).')) return;
                start(async () => {
                  const r = await loadStartingStructure({ replace: true });
                  if (!r.ok) return setError(r.error);
                  setError(null);
                  router.refresh();
                });
              }}
            >
              Reset from the SHA
            </Button>
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden /> Add entity
            </Button>
          </div>
        ) : null}
      </div>
      <p className="px-1 text-footnote text-label-2">SA structure from the {STRUCTURE_SOURCE}.</p>
      <FormError>{error}</FormError>

      {problems.length ? (
        <div className="rounded-[var(--radius-card)] bg-negative-soft p-4 text-subhead text-negative" role="alert">
          {problems.map((p) => (
            <p key={p} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {p}
            </p>
          ))}
        </div>
      ) : null}

      <section className="space-y-2">
        <OwnershipChart entities={shown.entities} holdings={shown.holdings} onSelect={editable ? (id) => setEditing(entities.find((e) => e.id === id) ?? null) : undefined} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-footnote text-label-2">
          {(Object.keys(ENTITY_KINDS) as EntityKind[]).filter((k) => shown.entities.some((e) => e.kind === k)).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-full" style={{ background: KIND_COLOUR[k] }} aria-hidden />
              {ENTITY_KINDS[k]}
            </span>
          ))}
          <span>Dashed: proposed</span>
          <span className="md:hidden">Scroll sideways to see the whole chart</span>
          {editable ? <span>Click a box to edit it</span> : null}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Who ultimately owns what</h2>
          <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {owned.map((e) => {
              const ups = ultimateOwners(e.id, shown.entities, shown.holdings);
              return (
                <div key={e.id} className="px-4 py-3">
                  <p className="text-body font-medium text-label">{e.name}</p>
                  <ul className="mt-2 space-y-2">
                    {ups.map((u) => (
                      <li key={u.ownerId}>
                        <div className="flex items-baseline justify-between gap-3 text-subhead">
                          <span className={cn(u.ownerId === UNALLOCATED ? 'text-label-2 italic' : 'text-label')}>
                            {name(u.ownerId)}
                            {u.paths.some((p) => p.length > 1) ? <span className="text-footnote text-label-2"> · via {[...new Set(u.paths.map((p) => p.slice(1).join(' → ')))].join('; ')}</span> : null}
                          </span>
                          <span className="num shrink-0 font-semibold text-label">{fmtPct(u.pct)}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, u.pct)}%`, background: u.ownerId === UNALLOCATED ? 'var(--label-3)' : KIND_COLOUR[entities.find((x) => x.id === u.ownerId)?.kind ?? 'COMPANY'] }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="px-4 text-footnote text-label-2">Shareholdings multiplied down every chain. “Not recorded yet” is the part of a company whose owner isn’t in the structure.</p>
        </section>

        <div className="space-y-6">
          <section className="space-y-1.5">
            <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Related parties</h2>
            <div className="space-y-3">
              {related.length === 0 ? <p className="rounded-[var(--radius-card)] bg-surface p-4 text-subhead text-label-2 shadow-card">No owner holds 20% or more of two entities.</p> : null}
              {related.map((g) => (
                <div key={g.ownerId} className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
                  <p className="flex items-center gap-2 text-subhead font-semibold text-label">
                    <Users className="size-4 text-caution" aria-hidden /> {name(g.ownerId)} has a significant stake in {g.stakes.length}
                  </p>
                  <ul className="mt-2 space-y-1 text-subhead">
                    {g.stakes.map((s) => (
                      <li key={s.id} className="flex justify-between gap-3">
                        <span className="text-label">{name(s.id)}</span>
                        <span className="num text-label-2">{fmtPct(s.pct)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-footnote text-label-2">Supply, licence or referral deals between these need written terms at arm’s length, and approval from the other shareholders.</p>
                </div>
              ))}
            </div>
          </section>

          {gaps.length ? (
            <section className="space-y-1.5">
              <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Owners still to record</h2>
              <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
                {gaps.map((e) => {
                  const total = shown.holdings.filter((h) => h.heldId === e.id).reduce((s, h) => s + h.pct, 0);
                  return (
                    <div key={e.id} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-subhead">
                      <span className="text-label">{e.name}</span>
                      <span className="num text-caution">{fmtPct(100 - total)} unrecorded</span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <section className="space-y-1.5">
        <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Entities</h2>
        <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
          {entities.map((e) => (
            <button key={e.id} type="button" disabled={!editable} onClick={() => setEditing(e)} className="flex w-full items-start gap-3 px-4 py-3 text-left enabled:hover:bg-surface-2">
              <span className="mt-1.5 inline-block size-2.5 shrink-0 rounded-full" style={{ background: KIND_COLOUR[e.kind] }} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-body text-label">
                  {e.name} {e.status === 'PROPOSED' ? <span className="text-footnote font-semibold text-caution">· Proposed</span> : null}
                </span>
                <span className="block text-footnote text-label-2">
                  {ENTITY_KINDS[e.kind]} · {JURISDICTIONS[e.jurisdiction] ?? e.jurisdiction}
                  {e.role ? ` · ${e.role}` : ''}
                </span>
                {e.notes ? <span className="mt-1 block text-footnote text-label-2">{e.notes}</span> : null}
              </span>
            </button>
          ))}
        </div>
      </section>

      <EntitySheet entity={editing} entities={entities} holdings={holdings} onClose={() => setEditing(null)} />
    </div>
  );
}

interface OwnerRow {
  holderId: string;
  pct: string;
  status: StructureStatus;
}

function EntitySheet({ entity, entities, holdings, onClose }: { entity: Entity | 'new' | null; entities: Entity[]; holdings: Holding[]; onClose: () => void }) {
  const open = entity !== null;
  const e = entity === 'new' || entity === null ? null : entity;
  return (
    <Sheet open={open} onClose={onClose} title={e ? `Edit ${e.name}` : 'Add an entity'} subtitle="A company, JV, trust, person or outside party, and who owns it.">
      {open ? <EntityForm key={e?.id ?? 'new'} entity={e} entities={entities} holdings={holdings} onDone={onClose} /> : null}
    </Sheet>
  );
}

function EntityForm({ entity, entities, holdings, onDone }: { entity: Entity | null; entities: Entity[]; holdings: Holding[]; onDone: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(entity?.name ?? '');
  const [kind, setKind] = useState<EntityKind>(entity?.kind ?? 'COMPANY');
  const [jurisdiction, setJurisdiction] = useState(entity?.jurisdiction ?? 'ZA');
  const [status, setStatus] = useState<StructureStatus>(entity?.status ?? 'PROPOSED');
  const [role, setRole] = useState(entity?.role ?? '');
  const [notes, setNotes] = useState(entity?.notes ?? '');
  const [owners, setOwners] = useState<OwnerRow[]>(entity ? holdings.filter((h) => h.heldId === entity.id).map((h) => ({ holderId: h.holderId, pct: String(h.pct), status: h.status })) : []);
  const candidates = entities.filter((x) => x.id !== entity?.id);
  const total = owners.reduce((s, o) => s + (Number(o.pct) || 0), 0);

  const save = () =>
    start(async () => {
      setError(null);
      const parsed = owners.map((o) => ({ holderId: o.holderId, pct: Number(o.pct), status: o.status }));
      if (parsed.some((o) => !o.holderId)) return setError('Choose who each owner is, or remove the empty row.');
      if (parsed.some((o) => !(o.pct > 0))) return setError('Each shareholding needs a percentage above 0.');
      const r = await saveStructureEntity({ id: entity?.id, name, kind, jurisdiction, status, role, notes, owners: parsed });
      if (!r.ok) return setError(r.error);
      onDone();
      router.refresh();
    });

  return (
    <div className="space-y-5">
      <TextField label="Name" value={name} onChange={(ev) => setName(ev.target.value)} autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ent-kind" className="mb-1.5 block px-1 text-footnote font-medium text-label-2">
            Kind
          </label>
          <select id="ent-kind" value={kind} onChange={(ev) => setKind(ev.target.value as EntityKind)} className={selectCls}>
            {Object.entries(ENTITY_KINDS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ent-jur" className="mb-1.5 block px-1 text-footnote font-medium text-label-2">
            Country
          </label>
          <select id="ent-jur" value={jurisdiction} onChange={(ev) => setJurisdiction(ev.target.value)} className={selectCls}>
            {Object.entries(JURISDICTIONS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <span className="block px-1 text-footnote font-medium text-label-2">Status</span>
        <SegmentedControl label="Status" value={status} onChange={setStatus} segments={Object.entries(STATUSES).map(([value, label]) => ({ value: value as StructureStatus, label }))} />
      </div>
      <TextField label="Role" value={role} onChange={(ev) => setRole(ev.target.value)} placeholder="e.g. Owns the new PCB; municipal exclusivity" />
      <div className="space-y-1.5">
        <label htmlFor="ent-notes" className="block px-1 text-footnote font-medium text-label-2">
          Notes
        </label>
        <textarea id="ent-notes" value={notes} onChange={(ev) => setNotes(ev.target.value)} rows={3} className="block w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3.5 py-2.5 text-body text-label focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-soft" />
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between px-1">
          <span className="text-footnote font-medium text-label-2">Owned by</span>
          <span className={cn('num text-footnote', total > 100 ? 'font-semibold text-negative' : 'text-label-2')}>{owners.length ? `${fmtPct(total)} recorded` : 'No owners recorded'}</span>
        </div>
        {owners.map((o, i) => (
          <div key={i} className="space-y-2 rounded-[var(--radius-control)] bg-surface-2 p-2">
            <div className="flex gap-2">
              <select aria-label="Owner" value={o.holderId} onChange={(ev) => setOwners(owners.map((x, j) => (j === i ? { ...x, holderId: ev.target.value } : x)))} className={selectCls}>
                <option value="">Choose…</option>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button type="button" aria-label="Remove this owner" onClick={() => setOwners(owners.filter((_, j) => j !== i))} className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-label-2 hover:bg-separator">
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-[6rem_1fr] gap-2">
              <div className="relative">
                <input aria-label="Percentage" inputMode="decimal" value={o.pct} onChange={(ev) => setOwners(owners.map((x, j) => (j === i ? { ...x, pct: ev.target.value.replace(/[^\d.]/g, '') } : x)))} className={cn(selectCls, 'num pr-7 text-right')} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label-2">%</span>
              </div>
              <select aria-label="Status of this shareholding" value={o.status} onChange={(ev) => setOwners(owners.map((x, j) => (j === i ? { ...x, status: ev.target.value as StructureStatus } : x)))} className={selectCls}>
                {Object.entries(STATUSES).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
        <Button variant="plain" onClick={() => setOwners([...owners, { holderId: '', pct: String(Math.max(0, 100 - total) || ''), status }])}>
          <Plus className="size-4" aria-hidden /> Add an owner
        </Button>
      </div>

      <FormError>{error}</FormError>
      <div className="flex flex-wrap justify-between gap-2">
        {entity ? (
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`Remove ${entity.name} and its shareholdings from the structure?`)) return;
              start(async () => {
                const r = await deleteStructureEntity(entity.id);
                if (!r.ok) return setError(r.error);
                onDone();
                router.refresh();
              });
            }}
          >
            Remove
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onDone}>
            Cancel
          </Button>
          <Button loading={pending} disabled={name.trim().length < 2} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}
