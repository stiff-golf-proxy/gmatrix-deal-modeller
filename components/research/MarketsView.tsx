'use client';

import { BellRing, Globe2, Plus, Settings2, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { acceptAllSuggestions, addMarketCountry, dismissCoverageAlert, saveResearchSettings, saveWeights } from '@/app/actions/research';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Sheet } from '@/components/ui/Sheet';
import { Slider } from '@/components/ui/Slider';
import { cn } from '@/components/ui/cn';
import { COUNTRY_OPTIONS, countryName } from '@/lib/geo/countries';
import { DEFAULT_FIT_WEIGHTS, FIT_FIELDS, FIT_LABEL, type FitWeights } from '@/lib/research/fit';
import type { MarketRow, RunView } from '@/lib/research/load';
import { DEFAULT_WEIGHTS, FACTOR_HELP, FACTOR_LABEL, FACTORS, rankCountries, validateWeights, weightsTotal, type FactorKey, type Weights } from '@/lib/research/ranking';
import { CoverageBadge, ErrorLine, EvidenceList, RunsList, scoreText, STAGE_LABEL, UnsourcedBadge, useAction } from './shared';

const TOP = 20;
const SHORT: Record<FactorKey, string> = { severity: 'Severity', easeOfEntry: 'Entry', network: 'Network', abilityToPay: 'Pay' };
const selectCls = 'min-h-11 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';

export function MarketsView({ rows, weights: saved, fitWeights, maxRunCostZar, runs, editable }: { rows: MarketRow[]; weights: Weights; fitWeights: FitWeights; maxRunCostZar: number; runs: RunView[]; editable: boolean }) {
  const [weights, setWeights] = useState<Weights>(saved);
  const [showAll, setShowAll] = useState(false);
  const [evidenceFor, setEvidenceFor] = useState<{ row: MarketRow; factor: FactorKey } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adding, setAdding] = useState('');
  const save = useAction();
  const add = useAction();
  const alerts = useAction();
  const acceptAll = useAction();
  const [acceptedNote, setAcceptedNote] = useState<string | null>(null);
  const pending = rows.reduce((t, r) => t + r.pendingSuggestions, 0);

  // Live, client-side: the table re-sorts as a slider moves. Only "Save weights" persists.
  const { ranked, needsScores } = useMemo(() => rankCountries(rows, weights), [rows, weights]);
  const problem = validateWeights(weights);
  const dirty = FACTORS.some((f) => weights[f] !== saved[f]);
  const total = weightsTotal(weights);
  const shown = showAll ? ranked : ranked.slice(0, TOP);
  const withAlerts = rows.filter((r) => r.coverageAlert);
  const listed = new Set(rows.map((r) => r.countryCode));

  if (!rows.length) {
    return (
      <Card>
        <EmptyState icon={Globe2} title="No countries yet" message="The candidate list is added on the next deploy. You can also add a country here." />
        {editable ? <AddCountry value={adding} setValue={setAdding} listed={listed} action={add} /> : null}
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-footnote text-label-2">
        Code decides, AI researches: the AI gathers sourced evidence and suggests scores; every score, weight and stage is set by a person. Claims without a source never count until someone confirms them.
      </p>

      {withAlerts.length ? (
        <Card className="space-y-3 border border-caution">
          <h2 className="flex items-center gap-2 text-headline font-semibold text-caution">
            <BellRing className="size-5" aria-hidden />
            Coverage changed
          </h2>
          <ul className="space-y-2">
            {withAlerts.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-caution-soft/50 px-3 py-2 text-subhead">
                <Link href={`/strategy/markets/${r.countryCode}`} className="font-semibold text-accent hover:underline">
                  {countryName(r.countryCode)}
                </Link>
                <span className="min-w-0 flex-1">{r.coverageAlert}</span>
                {editable ? (
                  <button type="button" disabled={alerts.pending} onClick={() => alerts.run(() => dismissCoverageAlert(r.id))} className="flex min-h-9 items-center gap-1 rounded-md px-2 text-footnote font-semibold text-label-2 hover:bg-surface">
                    <X className="size-4" aria-hidden />
                    Dismiss
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <ErrorLine error={alerts.error} />
        </Card>
      ) : null}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-headline font-semibold">Weights</h2>
            <p className="text-footnote text-label-2">Drag to see the ranking re-sort. Weights must total 100%.</p>
          </div>
          <span className={cn('num rounded-full px-3 py-1 text-subhead font-semibold', problem ? 'bg-negative-soft text-negative' : 'bg-positive-soft text-positive')} aria-live="polite">
            Total {Math.round(total)}%
          </span>
        </div>
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {FACTORS.map((f) => (
            <Slider key={f} label={FACTOR_LABEL[f]} value={weights[f]} min={0} max={100} step={5} display={`${weights[f]}%`} detail={FACTOR_HELP[f]} neutral={saved[f]} onChange={(v) => setWeights((w) => ({ ...w, [f]: v }))} />
          ))}
        </div>
        {problem ? <ErrorLine error={problem} /> : null}
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={!dirty || !!problem} loading={save.pending} onClick={() => save.run(() => saveWeights(weights))}>
              Save weights
            </Button>
            {dirty ? (
              <Button variant="plain" onClick={() => setWeights(saved)}>
                Undo changes
              </Button>
            ) : null}
            {FACTORS.some((f) => weights[f] !== DEFAULT_WEIGHTS[f]) ? (
              <Button variant="plain" onClick={() => setWeights(DEFAULT_WEIGHTS)}>
                Use defaults (40 / 30 / 20 / 10)
              </Button>
            ) : null}
            <ErrorLine error={save.error} />
          </div>
        ) : null}
      </Card>

      <Card className="space-y-3 p-0 sm:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          <h2 className="text-headline font-semibold">
            Ranking <span className="font-normal text-label-2">({ranked.length} scored)</span>
          </h2>
          <div className="flex items-center gap-2">
            {ranked.length > TOP ? (
              <Button variant="secondary" onClick={() => setShowAll((s) => !s)}>
                {showAll ? `Top ${TOP}` : `Show all ${ranked.length}`}
              </Button>
            ) : null}
            {editable ? (
              <Button variant="secondary" aria-label="Research settings" onClick={() => setSettingsOpen(true)}>
                <Settings2 className="size-4" aria-hidden />
              </Button>
            ) : null}
          </div>
        </div>
        {ranked.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-subhead">
              <thead className="border-y border-separator bg-surface-2/60 text-footnote text-label-2">
                <tr>
                  <th scope="col" className="w-10 py-2 pl-5 pr-2 font-medium">#</th>
                  <th scope="col" className="px-2 py-2 font-medium">Country</th>
                  {FACTORS.map((f) => (
                    <th key={f} scope="col" className="px-2 py-2 text-right font-medium" title={`${FACTOR_LABEL[f]} (${weights[f]}%)`}>
                      {SHORT[f]}
                      <span className="block text-caption font-normal text-label-3">{weights[f]}%</span>
                    </th>
                  ))}
                  <th scope="col" className="px-2 py-2 text-right font-medium">Weighted</th>
                  <th scope="col" className="px-2 py-2 font-medium">Coverage</th>
                  <th scope="col" className="px-2 py-2 font-medium">Evidence</th>
                  <th scope="col" className="py-2 pl-2 pr-5 font-medium">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-separator">
                {shown.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2/50">
                    <td className="num py-2 pl-5 pr-2 font-semibold text-label-2">{r.rank}</td>
                    <td className="px-2 py-2">
                      <Link href={`/strategy/markets/${r.countryCode}`} className="font-semibold text-accent hover:underline">
                        {countryName(r.countryCode)}
                      </Link>
                    </td>
                    {FACTORS.map((f) => (
                      <td key={f} className="px-1 py-1 text-right">
                        <button type="button" onClick={() => setEvidenceFor({ row: r, factor: f })} className="num min-h-9 min-w-10 rounded-md px-2 hover:bg-accent-soft hover:text-accent" aria-label={`${FACTOR_LABEL[f]} ${scoreText(r[f])} for ${countryName(r.countryCode)}: show evidence`}>
                          {scoreText(r[f])}
                        </button>
                      </td>
                    ))}
                    <td className="num px-2 py-2 text-right text-body font-semibold">{r.weighted.toFixed(2)}</td>
                    <td className="px-2 py-2">
                      <CoverageBadge {...r} />
                    </td>
                    <td className="px-2 py-2">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="num text-label-2">{r.evidenceCount}</span>
                        <UnsourcedBadge count={r.unsourcedCount} />
                      </span>
                    </td>
                    <td className="py-2 pl-2 pr-5 text-label-2">{STAGE_LABEL[r.stage]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 pb-4 text-subhead text-label-2">No country has all four scores yet. Open a country below, run research and accept or enter its scores.</p>
        )}
        <div className="h-1" />
      </Card>

      {needsScores.length ? (
        <Card className="space-y-3 p-0 sm:p-0">
          <div className="px-5 pt-4">
            <h2 className="text-headline font-semibold">
              Needs scores <span className="font-normal text-label-2">({needsScores.length})</span>
            </h2>
            <p className="text-footnote text-label-2">No rank until all four factors are scored. Coverage never removes a country from the list.</p>
          </div>
          {editable && pending ? (
            <div className="mx-5 flex flex-wrap items-center gap-3 rounded-lg bg-accent-soft/60 px-4 py-3">
              <p className="min-w-0 flex-1 text-subhead">
                <span className="font-semibold">{pending} suggested scores</span> from research are waiting. Review them country by country, or accept every one that has a source behind it.
              </p>
              <Button
                loading={acceptAll.pending}
                onClick={() =>
                  acceptAll.run(async () => {
                    const r = await acceptAllSuggestions();
                    if (r.ok && r.data) setAcceptedNote(`Accepted ${r.data.accepted} scores across ${r.data.countries} countries.${r.data.skipped ? ` ${r.data.skipped} without a source were left for review.` : ''}`);
                    return r;
                  })
                }
              >
                Accept all suggestions
              </Button>
              <ErrorLine error={acceptAll.error} />
            </div>
          ) : null}
          {acceptedNote ? <p className="px-5 text-footnote font-semibold text-positive">{acceptedNote}</p> : null}
          <ul className="divide-y divide-separator border-t border-separator">
            {needsScores.map((r) => {
              const missing = FACTORS.filter((f) => r[f] === null);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2.5">
                  <Link href={`/strategy/markets/${r.countryCode}`} className="min-w-36 font-semibold text-accent hover:underline">
                    {countryName(r.countryCode)}
                  </Link>
                  <span className="min-w-0 flex-1 text-footnote text-label-2">
                    {missing.length === 4 ? 'Not scored' : `Missing: ${missing.map((f) => FACTOR_LABEL[f].toLowerCase()).join(', ')}`}
                    {r.pendingSuggestions ? <span className="ml-2 font-semibold text-accent">· {r.pendingSuggestions} AI suggestion{r.pendingSuggestions === 1 ? '' : 's'} to review</span> : null}
                  </span>
                  <CoverageBadge {...r} />
                  <UnsourcedBadge count={r.unsourcedCount} />
                  <span className="text-footnote text-label-2">{STAGE_LABEL[r.stage]}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {editable ? (
          <Card className="space-y-3">
            <h2 className="text-headline font-semibold">Add a country</h2>
            <AddCountry value={adding} setValue={setAdding} listed={listed} action={add} />
          </Card>
        ) : null}
        <Card className="space-y-2">
          <h2 className="text-headline font-semibold">Recent research</h2>
          <RunsList runs={runs} />
        </Card>
      </div>

      <Sheet open={!!evidenceFor} onClose={() => setEvidenceFor(null)} title={evidenceFor ? `${countryName(evidenceFor.row.countryCode)} · ${FACTOR_LABEL[evidenceFor.factor]}` : ''} subtitle={evidenceFor ? `Score ${scoreText(evidenceFor.row[evidenceFor.factor])} of 10 · weight ${weights[evidenceFor.factor]}%` : undefined}>
        {evidenceFor ? (
          <div className="space-y-4">
            <p className="text-footnote text-label-2">{FACTOR_HELP[evidenceFor.factor]}</p>
            <EvidenceList items={evidenceFor.row.evidence[evidenceFor.factor] ?? []} editable={editable} empty="No evidence for this factor yet. Run research on the country page." />
            <Link href={`/strategy/markets/${evidenceFor.row.countryCode}`} className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
              Open {countryName(evidenceFor.row.countryCode)} →
            </Link>
          </div>
        ) : null}
      </Sheet>

      {editable ? <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} fitWeights={fitWeights} maxRunCostZar={maxRunCostZar} /> : null}
    </div>
  );
}

function AddCountry({ value, setValue, listed, action }: { value: string; setValue: (v: string) => void; listed: Set<string>; action: ReturnType<typeof useAction> }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <label htmlFor="add-country" className="sr-only">
          Country
        </label>
        <select id="add-country" value={value} onChange={(e) => setValue(e.target.value)} className={cn(selectCls, 'min-w-0 flex-1')}>
          <option value="">Choose a country…</option>
          {COUNTRY_OPTIONS.filter((c) => !listed.has(c.code)).map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
        <Button disabled={!value} loading={action.pending} onClick={() => action.run(() => addMarketCountry(value), () => setValue(''))}>
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </div>
      <p className="text-footnote text-label-2">It starts unscored and earns its rank from evidence.</p>
      <ErrorLine error={action.error} />
    </div>
  );
}

function SettingsSheet({ open, onClose, fitWeights, maxRunCostZar }: { open: boolean; onClose: () => void; fitWeights: FitWeights; maxRunCostZar: number }) {
  const [fw, setFw] = useState<FitWeights>(fitWeights);
  const [cap, setCap] = useState(String(maxRunCostZar));
  const action = useAction();
  const total = FIT_FIELDS.reduce((t, f) => t + (Number(fw[f]) || 0), 0);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Research settings"
      subtitle="Reseller fit weights and the spend cap per AI run."
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <Button loading={action.pending} onClick={() => action.run(() => saveResearchSettings({ fitWeights: fw, maxRunCostZar: Number(cap) }), onClose)}>
            Save
          </Button>
          <Button variant="plain" onClick={() => setFw(DEFAULT_FIT_WEIGHTS)}>
            Equal weights
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <fieldset className="space-y-3">
          <legend className="mb-1 text-subhead font-semibold">Fit weights (must total 100%)</legend>
          {FIT_FIELDS.map((f) => (
            <label key={f} className="flex items-center justify-between gap-3 text-subhead">
              <span>{FIT_LABEL[f]}</span>
              <span className="flex items-center gap-1">
                <input type="number" inputMode="decimal" min={0} max={100} value={fw[f]} onChange={(e) => setFw((w) => ({ ...w, [f]: Number(e.target.value) }))} className="num min-h-11 w-20 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-right" />%
              </span>
            </label>
          ))}
          <p className={cn('num text-footnote font-semibold', Math.abs(total - 100) < 1e-6 ? 'text-positive' : 'text-negative')}>Total {total}%</p>
        </fieldset>
        <label className="flex items-center justify-between gap-3 text-subhead">
          <span>
            Spend cap per research run
            <span className="block text-footnote text-label-2">Counts toward the monthly AI budget in Settings → Advisor.</span>
          </span>
          <span className="flex items-center gap-1">
            R
            <input type="number" inputMode="decimal" min={5} max={2000} value={cap} onChange={(e) => setCap(e.target.value)} className="num min-h-11 w-24 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-right" />
          </span>
        </label>
        <ErrorLine error={action.error} />
      </div>
    </Sheet>
  );
}
