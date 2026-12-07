'use client';

import { AlertTriangle, Map as MapIcon, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { deleteExclusivity, loadStartingExclusivities, saveExclusivity } from '@/app/actions/exclusivity';
import { FormError } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { cn } from '@/components/ui/cn';
import { formatNumber } from '@/lib/format';
import { ALL_PRODUCTS, ALL_SECTORS, clashes, endDate, EXCLUSIVITY_STATUSES, matrix, TERRITORIES, territoryLabel, volumeCheck, WORLDWIDE, type Exclusivity, type ExclusivityStatus } from '@/lib/strategy/exclusivity';
import type { DealOption } from '@/lib/strategy/loadExclusivity';

const selectCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';
const areaCls = 'block w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3.5 py-2.5 text-body text-label focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-soft';
const labelCls = 'mb-1.5 block px-1 text-footnote font-medium text-label-2';

const STATUS_TONE: Record<ExclusivityStatus, 'positive' | 'caution' | 'neutral'> = { AGREED: 'positive', PROPOSED: 'caution', LAPSED: 'neutral' };
const chipCls: Record<ExclusivityStatus, string> = {
  AGREED: 'border-positive bg-positive-soft text-positive',
  PROPOSED: 'border-dashed border-caution bg-caution-soft text-caution',
  LAPSED: 'border-separator-strong bg-surface-2 text-label-3 line-through',
};

type EntityOption = { id: string; name: string };

export function ExclusivityView({ exclusivities, deals, entities, editable }: { exclusivities: Exclusivity[]; deals: DealOption[]; entities: EntityOption[]; editable: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Exclusivity | 'new' | null>(null);
  const territories = useMemo(() => [...new Set(exclusivities.map((e) => e.territory).filter((t) => t !== WORLDWIDE))], [exclusivities]);
  const [territory, setTerritory] = useState<string>('ALL');
  const grid = matrix(exclusivities, territory === 'ALL' ? null : territory);
  const found = clashes(exclusivities);
  const byId = new Map(exclusivities.map((e) => [e.id, e]));
  const dealById = new Map(deals.map((d) => [d.id, d]));
  const entityName = new Map(entities.map((e) => [e.id, e.name]));

  if (exclusivities.length === 0) {
    return (
      <>
        <EmptyState
          icon={MapIcon}
          title="No exclusivities yet"
          message="Record every exclusive right G-Matrix has granted or offered: product, sector, territory, term and the minimums that keep it alive. Start from the three on the table (aMadlozi tipping control, the Fidelity JV, the Harambe JV) and edit from there."
          action={
            editable ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  loading={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await loadStartingExclusivities();
                      if (!r.ok) return setError(r.error);
                      router.refresh();
                    })
                  }
                >
                  Start with the three on the table
                </Button>
                <Button variant="secondary" onClick={() => setEditing('new')}>
                  Add an exclusivity
                </Button>
              </div>
            ) : undefined
          }
        />
        <FormError>{error}</FormError>
        <ExclusivitySheet value={editing} deals={deals} entities={entities} all={exclusivities} onClose={() => setEditing(null)} />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="overflow-x-auto">
          <SegmentedControl
            label="Territory"
            value={territory}
            onChange={setTerritory}
            segments={[{ value: 'ALL', label: 'All territories' }, ...territories.map((t) => ({ value: t, label: territoryLabel(t) }))]}
          />
        </div>
        {editable ? (
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden /> Add exclusivity
          </Button>
        ) : null}
      </div>

      {found.length ? (
        <section className="space-y-2" aria-labelledby="clashes">
          <h2 id="clashes" className="px-1 text-footnote font-semibold uppercase tracking-wide text-label-2">
            Overlaps
          </h2>
          {found.map((c) => {
            const a = byId.get(c.a)!;
            const b = byId.get(c.b)!;
            return (
              <div key={`${c.a}-${c.b}`} role={c.severity === 'CONFLICT' ? 'alert' : undefined} className={cn('flex items-start gap-2 rounded-[var(--radius-card)] p-4 text-subhead', c.severity === 'CONFLICT' ? 'bg-negative-soft text-negative' : 'bg-caution-soft text-caution')}>
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>
                  <strong>{c.severity === 'CONFLICT' ? 'Conflict' : 'Possible overlap'}:</strong> {a.holder} and {b.holder} both cover {c.product}, {c.sector.toLowerCase()}, in {territoryLabel(c.territory)}.{' '}
                  {c.severity === 'CONFLICT' ? 'Both are agreed: one of them can’t be honoured as written.' : 'Settle the scope before either is agreed.'}
                </p>
              </div>
            );
          })}
        </section>
      ) : (
        <p className="px-1 text-footnote text-label-2">No overlapping rights: no two holders share a product, sector, territory and period.</p>
      )}

      <section className="space-y-2" aria-labelledby="map">
        <h2 id="map" className="px-1 text-footnote font-semibold uppercase tracking-wide text-label-2">
          Map: product by sector{territory === 'ALL' ? '' : `, ${territoryLabel(territory)}`}
        </h2>
        <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[36rem] border-collapse text-subhead">
            <thead>
              <tr>
                <th scope="col" className="w-56 border-b border-separator p-3 text-left text-footnote font-medium text-label-2">
                  Product
                </th>
                {grid.sectors.map((s) => (
                  <th key={s} scope="col" className={cn('min-w-44 border-b border-l border-separator p-3 text-left text-footnote font-medium', s === ALL_SECTORS ? 'italic text-label-2' : 'text-label')}>
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.products.map((p) => (
                <tr key={p}>
                  <th scope="row" className={cn('border-b border-separator p-3 text-left align-top font-medium', p === ALL_PRODUCTS ? 'italic text-label-2' : 'text-label')}>
                    {p}
                  </th>
                  {grid.sectors.map((s) => {
                    const items = grid.cell(p, s);
                    return (
                      <td key={s} className="border-b border-l border-separator p-2 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          {items.map((e) => {
                            const chip = (
                              <>
                                <span className="font-semibold">{e.holder}</span>
                                <span className="opacity-80">
                                  {territory === 'ALL' || e.territory === WORLDWIDE ? ` · ${territoryLabel(e.territory)}` : ''} · {EXCLUSIVITY_STATUSES[e.status]}
                                </span>
                              </>
                            );
                            return editable ? (
                              <button key={e.id} type="button" onClick={() => setEditing(e)} className={cn('rounded-full border px-2.5 py-1 text-left text-caption hover:opacity-80', chipCls[e.status])}>
                                {chip}
                              </button>
                            ) : (
                              <span key={e.id} className={cn('rounded-full border px-2.5 py-1 text-caption', chipCls[e.status])}>
                                {chip}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-1 text-footnote text-label-2">Solid: agreed. Dashed: proposed. Struck through: lapsed. “All products”, “All sectors” and worldwide rights overlap everything in their dimension.{editable ? ' Click a holder to edit.' : ''}</p>
      </section>

      <section className="space-y-2" aria-labelledby="list">
        <h2 id="list" className="px-1 text-footnote font-semibold uppercase tracking-wide text-label-2">
          Exclusivities and minimums
        </h2>
        <div className="grid gap-3 lg:grid-cols-2">
          {grid.shown.map((e) => (
            <ExclusivityCard key={e.id} e={e} deal={e.dealId ? dealById.get(e.dealId) : undefined} entity={e.entityId ? entityName.get(e.entityId) : undefined} onEdit={editable ? () => setEditing(e) : undefined} />
          ))}
        </div>
      </section>

      <ExclusivitySheet value={editing} deals={deals} entities={entities} all={exclusivities} onClose={() => setEditing(null)} />
    </div>
  );
}

function ExclusivityCard({ e, deal, entity, onEdit }: { e: Exclusivity; deal?: DealOption; entity?: string; onEdit?: () => void }) {
  const unit = e.unitLabel ?? deal?.unitLabel ?? 'units';
  const check = deal?.curve ? volumeCheck(deal.curve, e) : null;
  const end = endDate(e);
  const term = [e.startDate ? `From ${e.startDate}` : e.fromMonth ? `From programme month ${e.fromMonth}` : 'Start not fixed', e.termMonths ? `${e.termMonths} months${end ? ` (to ${end})` : ''}` : 'term not agreed'].join(', ');
  return (
    <article className="space-y-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-card)]">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-headline text-label">{e.holder}</h3>
          <p className="text-subhead text-label-2">
            {e.product} · {e.sector} · {territoryLabel(e.territory)}
          </p>
        </div>
        <Badge tone={STATUS_TONE[e.status]}>{EXCLUSIVITY_STATUSES[e.status]}</Badge>
      </header>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-footnote">
        <dt className="text-label-2">Term</dt>
        <dd className="text-label">{term}</dd>
        {entity ? (
          <>
            <dt className="text-label-2">Entity</dt>
            <dd className="text-label">{entity}</dd>
          </>
        ) : null}
        <dt className="text-label-2">Deal</dt>
        <dd className="text-label">
          {deal ? (
            <Link href={`/deals/${deal.id}`} className="text-accent hover:underline">
              {deal.reference} · {deal.title}
            </Link>
          ) : (
            'Not linked'
          )}
        </dd>
      </dl>

      {e.minimums.length ? (
        <div>
          <table className="w-full text-footnote">
            <thead>
              <tr className="text-label-2">
                <th scope="col" className="py-1 text-left font-medium">
                  Contract year
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Minimum
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Modelled
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  <span className="sr-only">Result</span>
                </th>
              </tr>
            </thead>
            <tbody className="num">
              {(check?.years ?? e.minimums.map((m) => ({ year: m.year, minimum: m.units, modelled: null, partial: false, shortfall: 0 }))).map((y) => (
                <tr key={y.year} className="border-t border-separator">
                  <td className="py-1.5 text-label">Year {y.year}</td>
                  <td className="py-1.5 text-right text-label">{formatNumber(y.minimum)}</td>
                  <td className="py-1.5 text-right text-label">{y.modelled === null ? '—' : formatNumber(y.modelled)}</td>
                  <td className="py-1.5 pl-2 text-right">
                    {y.modelled === null ? null : y.partial ? (
                      <Badge tone="neutral">Past model end</Badge>
                    ) : y.shortfall > 0 ? (
                      <Badge tone="negative">{formatNumber(y.shortfall)} short</Badge>
                    ) : (
                      <Badge tone="positive">Met</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-caption text-label-2">
            {check ? `${unit[0]!.toUpperCase()}${unit.slice(1)} from the deal’s base-case rollout. Year 1 includes anything deployed before the exclusivity starts.` : deal ? 'The linked deal isn’t modelled as a programme, so there’s no rollout to check against.' : 'Link a modelled deal to check these against its rollout.'}
          </p>
        </div>
      ) : (
        <p className="text-footnote text-label-2">No minimums recorded.</p>
      )}

      {e.triggers.length ? (
        <ul className="space-y-1 text-footnote">
          {(check?.triggers ?? e.triggers.map((t) => ({ ...t, month: undefined as number | null | undefined }))).map((t, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="text-label">
                At {formatNumber(t.units)} {unit}: {t.label}
              </span>
              <span className="shrink-0 text-label-2">{t.month === undefined ? '' : t.month === null ? 'Not reached in the model' : `Month ${t.month}`}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {e.carveOuts ? (
        <p className="text-footnote">
          <span className="font-medium text-label">Carve-outs: </span>
          <span className="text-label-2">{e.carveOuts}</span>
        </p>
      ) : null}
      {e.notes ? <p className="text-footnote text-label-2">{e.notes}</p> : null}
      {onEdit ? (
        <Button variant="plain" onClick={onEdit}>
          Edit
        </Button>
      ) : null}
    </article>
  );
}

function ExclusivitySheet({ value, deals, entities, all, onClose }: { value: Exclusivity | 'new' | null; deals: DealOption[]; entities: EntityOption[]; all: Exclusivity[]; onClose: () => void }) {
  const open = value !== null;
  const e = value === 'new' || value === null ? null : value;
  return (
    <Sheet open={open} onClose={onClose} title={e ? `Edit ${e.holder}` : 'Add an exclusivity'} subtitle="Who holds it, what it covers, for how long, and the minimums that keep it alive.">
      {open ? <ExclusivityForm key={e?.id ?? 'new'} value={e} deals={deals} entities={entities} all={all} onDone={onClose} /> : null}
    </Sheet>
  );
}

const toNum = (s: string) => (s.trim() === '' ? null : Number(s.replace(/[\s,]/g, '')));

function ExclusivityForm({ value, deals, entities, all, onDone }: { value: Exclusivity | null; deals: DealOption[]; entities: EntityOption[]; all: Exclusivity[]; onDone: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [holder, setHolder] = useState(value?.holder ?? '');
  const [entityId, setEntityId] = useState(value?.entityId ?? '');
  const [dealId, setDealId] = useState(value?.dealId ?? '');
  const [product, setProduct] = useState(value?.product ?? '');
  const [sector, setSector] = useState(value?.sector ?? '');
  const [territory, setTerritory] = useState(value?.territory ?? 'ZA');
  const [status, setStatus] = useState<ExclusivityStatus>(value?.status ?? 'PROPOSED');
  const [startDate, setStartDate] = useState(value?.startDate ?? '');
  const [termMonths, setTermMonths] = useState(value?.termMonths ? String(value.termMonths) : '');
  const [fromMonth, setFromMonth] = useState(value?.fromMonth ? String(value.fromMonth) : '');
  const [unitLabel, setUnitLabel] = useState(value?.unitLabel ?? '');
  const [minimums, setMinimums] = useState(value?.minimums.map((m) => ({ year: String(m.year), units: String(m.units) })) ?? []);
  const [triggers, setTriggers] = useState(value?.triggers.map((t) => ({ units: String(t.units), label: t.label })) ?? []);
  const [carveOuts, setCarveOuts] = useState(value?.carveOuts ?? '');
  const [notes, setNotes] = useState(value?.notes ?? '');
  const suggest = (k: 'product' | 'sector', wild: string) => [wild, ...new Set(all.map((e) => e[k]).filter((v) => v !== wild))];

  const save = () =>
    start(async () => {
      setError(null);
      const mins = minimums.map((m) => ({ year: toNum(m.year), units: toNum(m.units) }));
      if (mins.some((m) => m.year === null || m.units === null || Number.isNaN(m.year) || Number.isNaN(m.units))) return setError('Give each minimum a contract year and a number of units, or remove the row.');
      const trs = triggers.map((t) => ({ units: toNum(t.units), label: t.label }));
      if (trs.some((t) => t.units === null || Number.isNaN(t.units))) return setError('Give each threshold a number of units, or remove the row.');
      const term = toNum(termMonths);
      const from = toNum(fromMonth);
      if ((term !== null && Number.isNaN(term)) || (from !== null && Number.isNaN(from))) return setError('Term and start month must be whole numbers.');
      const r = await saveExclusivity({
        id: value?.id,
        holder,
        entityId: entityId || null,
        dealId: dealId || null,
        product,
        sector,
        territory,
        status,
        startDate: startDate || null,
        termMonths: term,
        fromMonth: from,
        unitLabel,
        minimums: mins as { year: number; units: number }[],
        triggers: trs as { units: number; label: string }[],
        carveOuts,
        notes,
      });
      if (!r.ok) return setError(r.error);
      onDone();
      router.refresh();
    });

  return (
    <div className="space-y-5">
      <TextField label="Holder" value={holder} onChange={(ev) => setHolder(ev.target.value)} placeholder="e.g. Harambe JV IP Co" autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ex-entity" className={labelCls}>
            Entity in the structure
          </label>
          <select
            id="ex-entity"
            value={entityId}
            onChange={(ev) => {
              setEntityId(ev.target.value);
              const name = entities.find((x) => x.id === ev.target.value)?.name;
              if (name && !holder.trim()) setHolder(name);
            }}
            className={selectCls}
          >
            <option value="">None</option>
            {entities.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ex-deal" className={labelCls}>
            Deal
          </label>
          <select id="ex-deal" value={dealId} onChange={(ev) => setDealId(ev.target.value)} className={selectCls}>
            <option value="">None</option>
            {deals.map((d) => (
              <option key={d.id} value={d.id}>
                {d.reference} · {d.title}
                {d.curve ? '' : ' (not modelled)'}
              </option>
            ))}
          </select>
        </div>
      </div>
      <TextField label="Product" value={product} onChange={(ev) => setProduct(ev.target.value)} list="ex-products" placeholder={`e.g. RAMAC P1 Ultra, or “${ALL_PRODUCTS}”`} autoComplete="off" />
      <datalist id="ex-products">
        {suggest('product', ALL_PRODUCTS).map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <TextField label="Sector" value={sector} onChange={(ev) => setSector(ev.target.value)} list="ex-sectors" placeholder="e.g. Municipal" autoComplete="off" />
          <datalist id="ex-sectors">
            {suggest('sector', ALL_SECTORS).map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor="ex-territory" className={labelCls}>
            Territory
          </label>
          <select id="ex-territory" value={territory} onChange={(ev) => setTerritory(ev.target.value)} className={selectCls}>
            {Object.entries(TERRITORIES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
            {territory in TERRITORIES ? null : <option value={territory}>{territory}</option>}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <span className="block px-1 text-footnote font-medium text-label-2">Status</span>
        <SegmentedControl label="Status" value={status} onChange={setStatus} segments={Object.entries(EXCLUSIVITY_STATUSES).map(([v, l]) => ({ value: v as ExclusivityStatus, label: l }))} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="ex-start" className={labelCls}>
            Start date
          </label>
          <input id="ex-start" type="date" value={startDate} onChange={(ev) => setStartDate(ev.target.value)} className={selectCls} />
        </div>
        <TextField label="Term (months)" inputMode="numeric" value={termMonths} onChange={(ev) => setTermMonths(ev.target.value.replace(/\D/g, ''))} placeholder="Not agreed" />
        <TextField label="Starts in deal month" inputMode="numeric" value={fromMonth} onChange={(ev) => setFromMonth(ev.target.value.replace(/\D/g, ''))} placeholder="1" />
      </div>
      <TextField label="Units are" value={unitLabel} onChange={(ev) => setUnitLabel(ev.target.value)} placeholder="e.g. trucks, buttons, sensors" />

      <div className="space-y-2">
        <span className="block px-1 text-footnote font-medium text-label-2">Yearly minimums</span>
        {minimums.map((m, i) => (
          <div key={i} className="grid grid-cols-[6rem_1fr_auto] gap-2">
            <input aria-label="Contract year" inputMode="numeric" value={m.year} onChange={(ev) => setMinimums(minimums.map((x, j) => (j === i ? { ...x, year: ev.target.value.replace(/\D/g, '') } : x)))} className={cn(selectCls, 'num')} placeholder="Year" />
            <input aria-label="Minimum units" inputMode="numeric" value={m.units} onChange={(ev) => setMinimums(minimums.map((x, j) => (j === i ? { ...x, units: ev.target.value.replace(/[^\d.]/g, '') } : x)))} className={cn(selectCls, 'num text-right')} placeholder="Units" />
            <button type="button" aria-label="Remove this minimum" onClick={() => setMinimums(minimums.filter((_, j) => j !== i))} className="flex size-11 items-center justify-center rounded-[var(--radius-control)] text-label-2 hover:bg-separator">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
        <Button variant="plain" onClick={() => setMinimums([...minimums, { year: String(minimums.length + 1), units: '' }])}>
          <Plus className="size-4" aria-hidden /> Add a year
        </Button>
      </div>

      <div className="space-y-2">
        <span className="block px-1 text-footnote font-medium text-label-2">Volume thresholds (cumulative)</span>
        {triggers.map((t, i) => (
          <div key={i} className="grid grid-cols-[7rem_1fr_auto] gap-2">
            <input aria-label="Threshold units" inputMode="numeric" value={t.units} onChange={(ev) => setTriggers(triggers.map((x, j) => (j === i ? { ...x, units: ev.target.value.replace(/[^\d.]/g, '') } : x)))} className={cn(selectCls, 'num text-right')} placeholder="Units" />
            <input aria-label="What it unlocks" value={t.label} onChange={(ev) => setTriggers(triggers.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)))} className={selectCls} placeholder="e.g. New PCB owned by the JV" />
            <button type="button" aria-label="Remove this threshold" onClick={() => setTriggers(triggers.filter((_, j) => j !== i))} className="flex size-11 items-center justify-center rounded-[var(--radius-control)] text-label-2 hover:bg-separator">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
        <Button variant="plain" onClick={() => setTriggers([...triggers, { units: '', label: '' }])}>
          <Plus className="size-4" aria-hidden /> Add a threshold
        </Button>
      </div>

      <div>
        <label htmlFor="ex-carve" className={labelCls}>
          Carve-outs
        </label>
        <textarea id="ex-carve" value={carveOuts} onChange={(ev) => setCarveOuts(ev.target.value)} rows={2} className={areaCls} />
      </div>
      <div>
        <label htmlFor="ex-notes" className={labelCls}>
          Notes
        </label>
        <textarea id="ex-notes" value={notes} onChange={(ev) => setNotes(ev.target.value)} rows={3} className={areaCls} />
      </div>

      <FormError>{error}</FormError>
      <div className="flex flex-wrap justify-between gap-2">
        {value ? (
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`Remove ${value.holder}’s exclusivity on ${value.product}?`)) return;
              start(async () => {
                const r = await deleteExclusivity(value.id);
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
          <Button loading={pending} disabled={holder.trim().length < 2 || product.trim().length < 2 || sector.trim().length < 2} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}
