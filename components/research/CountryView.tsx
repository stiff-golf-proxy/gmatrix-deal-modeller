'use client';

import { AlertTriangle, BellRing, ChevronLeft, Search, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { addEvidence, dismissCoverageAlert, dismissSuggestion, discardProposedField, saveProfileField, setFactorScore, startResearch, updateMarketCountry } from '@/app/actions/research';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cn } from '@/components/ui/cn';
import { countryName } from '@/lib/geo/countries';
import type { CountryData } from '@/lib/research/load';
import { canAcceptSuggestion, FACTOR_ENUM, FACTOR_HELP, FACTOR_LABEL, FACTORS, weightedScore, type FactorKey, type NetworkStatus } from '@/lib/research/ranking';
import { PROFILE_FIELDS, PROFILE_LABEL, type ProfileField } from '@/lib/research/schemas';
import { CandidatesSection } from './CandidatesSection';
import { CoverageBadge, ErrorLine, EvidenceList, RunsList, scoreText, STAGE_LABEL, usePollWhileRunning, useAction } from './shared';

const selectCls = 'min-h-11 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';
const areaCls = 'block w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3.5 py-2.5 text-body text-label focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-soft';
const STATUSES: NetworkStatus[] = ['UNKNOWN', 'LIVE', 'PARTIAL', 'NONE'];
const STATUS_LABEL: Record<NetworkStatus, string> = { UNKNOWN: 'Unknown', LIVE: 'Live (national)', PARTIAL: 'Partial', NONE: 'None' };
/** Most likely blockers for a radio device: always shown first and flagged. */
const BLOCKER_FIELDS: ProfileField[] = ['typeApproval', 'importRules'];

export function CountryView({ data, editable }: { data: CountryData; editable: boolean }) {
  const { country: c, evidence, runs } = data;
  const name = countryName(c.countryCode);
  const running = usePollWhileRunning(runs);
  const isRunning = (type: string, candidateId?: string) => runs.some((r) => r.status === 'RUNNING' && r.type === type && (candidateId ? r.candidateId === candidateId : true));
  const research = useAction();
  const header = useAction();
  const weighted = weightedScore(c, data.weights);

  return (
    <div className="space-y-6">
      <Link href="/strategy/markets" className="inline-flex min-h-11 items-center gap-1 text-subhead font-semibold text-accent hover:underline">
        <ChevronLeft className="size-4" aria-hidden />
        All markets
      </Link>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-title-2 font-semibold">{name}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <CoverageBadge {...c} />
              <Badge tone={c.stage === 'ACTIVE' ? 'positive' : c.stage === 'PARKED' ? 'neutral' : 'caution'}>{STAGE_LABEL[c.stage]}</Badge>
              {c.shortlisted ? <Badge tone="positive">Shortlisted</Badge> : null}
            </div>
          </div>
          <div className="text-right">
            <div className="text-footnote text-label-2">Weighted score</div>
            <div className="num text-title-1 font-semibold">{weighted === null ? '—' : weighted.toFixed(2)}</div>
            <div className="text-caption text-label-2">{weighted === null ? 'Score all four factors to rank' : 'out of 10'}</div>
          </div>
        </div>
        {editable ? (
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="block px-1 text-footnote font-medium text-label-2">Stage</span>
              <select value={c.stage} disabled={header.pending} onChange={(e) => header.run(() => updateMarketCountry(c.id, { stage: e.target.value as 'CANDIDATE' }))} className={selectCls}>
                {Object.entries(STAGE_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <Button variant={c.shortlisted ? 'secondary' : 'primary'} loading={header.pending} onClick={() => header.run(() => updateMarketCountry(c.id, { shortlisted: !c.shortlisted }))}>
              {c.shortlisted ? 'Remove from shortlist' : 'Add to shortlist'}
            </Button>
            <Button variant="secondary" disabled={isRunning('COUNTRY_SCORES')} loading={research.pending} onClick={() => research.run(() => startResearch('COUNTRY_SCORES', c.id))}>
              <Sparkles className="size-4" aria-hidden />
              {isRunning('COUNTRY_SCORES') ? 'Researching…' : 'Research this country'}
            </Button>
          </div>
        ) : null}
        <ErrorLine error={header.error ?? research.error} />
        {editable ? <Notes countryId={c.id} notes={c.notes} /> : c.notes ? <p className="whitespace-pre-wrap text-subhead">{c.notes}</p> : null}
      </Card>

      {c.coverageAlert ? (
        <Card className="flex flex-wrap items-center gap-3 border border-caution">
          <BellRing className="size-5 text-caution" aria-hidden />
          <p className="min-w-0 flex-1 text-subhead">
            <span className="font-semibold text-caution">Coverage changed: </span>
            {c.coverageAlert}
          </p>
          {editable ? (
            <Button variant="plain" onClick={() => header.run(() => dismissCoverageAlert(c.id))}>
              <X className="size-4" aria-hidden />
              Dismiss
            </Button>
          ) : null}
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-labelledby="scores-h" className="space-y-4">
          <h2 id="scores-h" className="text-headline font-semibold">
            Scores and evidence
          </h2>
          {FACTORS.map((f) => (
            <FactorCard key={f} factor={f} data={data} editable={editable} />
          ))}
        </section>
        <aside className="space-y-6">
          <CoverageCard data={data} editable={editable} running={isRunning('COVERAGE_CHECK')} />
          <Card className="space-y-2">
            <h2 className="text-headline font-semibold">Research runs</h2>
            <RunsList runs={runs} empty="No research yet. Start with “Research this country”." />
            {running ? <p className="text-caption text-label-3">Updating while research runs…</p> : null}
          </Card>
        </aside>
      </div>

      <ProfileSection data={data} editable={editable} running={isRunning('COUNTRY_PROFILE')} evidence={evidence} />

      <CandidatesSection data={data} editable={editable} isRunning={isRunning} />
    </div>
  );
}

function Notes({ countryId, notes }: { countryId: string; notes: string | null }) {
  const [v, setV] = useState(notes ?? '');
  const a = useAction();
  return (
    <div className="space-y-1.5">
      <label htmlFor="notes" className="block px-1 text-footnote font-medium text-label-2">
        Notes
      </label>
      <textarea id="notes" rows={2} value={v} onChange={(e) => setV(e.target.value)} className={areaCls} />
      {v !== (notes ?? '') ? (
        <Button variant="secondary" loading={a.pending} onClick={() => a.run(() => updateMarketCountry(countryId, { notes: v }))}>
          Save notes
        </Button>
      ) : null}
      <ErrorLine error={a.error} />
    </div>
  );
}

function FactorCard({ factor, data, editable }: { factor: FactorKey; data: CountryData; editable: boolean }) {
  const c = data.country;
  const items = data.evidence.filter((e) => e.factor === FACTOR_ENUM[factor] && !e.candidateId);
  const suggestion = c.suggestions[factor];
  const [draft, setDraft] = useState(c[factor] === null ? '' : String(c[factor]));
  const [adding, setAdding] = useState(false);
  const a = useAction();
  const acceptable = canAcceptSuggestion(items);
  const parsed = draft.trim() === '' ? null : Number(draft);
  const changed = parsed !== c[factor];
  const valid = parsed === null || (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10);
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-headline font-semibold">
            {FACTOR_LABEL[factor]} <span className="text-footnote font-normal text-label-2">· weight {data.weights[factor]}%</span>
          </h3>
          <p className="text-footnote text-label-2">{FACTOR_HELP[factor]}</p>
        </div>
        <div className="text-right">
          <div className="num text-title-2 font-semibold">{scoreText(c[factor])}</div>
          <div className="text-caption text-label-2">of 10</div>
        </div>
      </div>

      {suggestion ? (
        <div className="space-y-2 rounded-lg border border-accent/40 bg-accent-soft/40 p-3">
          <p className="flex items-center gap-1.5 text-subhead font-semibold text-accent">
            <Sparkles className="size-4" aria-hidden />
            AI suggests {scoreText(suggestion.score)} / 10
          </p>
          <p className="text-footnote text-label">{suggestion.reasoning}</p>
          {editable ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={!acceptable} loading={a.pending} onClick={() => a.run(() => setFactorScore(c.id, factor, suggestion.score, { accept: true }), () => setDraft(String(suggestion.score)))}>
                Accept {scoreText(suggestion.score)}
              </Button>
              <Button variant="plain" onClick={() => setDraft(String(suggestion.score))}>
                Edit before saving
              </Button>
              <Button variant="plain" onClick={() => a.run(() => dismissSuggestion(c.id, factor))}>
                Dismiss
              </Button>
              {!acceptable ? <p className="w-full text-footnote text-caution">No sourced evidence behind this suggestion. Confirm a source below, or type your own score.</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {editable ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1">
            <span className="block px-1 text-footnote font-medium text-label-2">Your score (0–10)</span>
            <input type="number" inputMode="decimal" min={0} max={10} step={0.5} value={draft} onChange={(e) => setDraft(e.target.value)} className={cn('num min-h-11 w-28 rounded-[var(--radius-control)] border bg-surface px-3 text-right', valid ? 'border-separator-strong' : 'border-negative')} aria-invalid={!valid} />
          </label>
          <Button variant="secondary" disabled={!changed || !valid} loading={a.pending} onClick={() => a.run(() => setFactorScore(c.id, factor, parsed))}>
            Save score
          </Button>
          <Button variant="plain" onClick={() => setAdding((x) => !x)}>
            {adding ? 'Cancel' : 'Add evidence'}
          </Button>
        </div>
      ) : null}
      <ErrorLine error={a.error} />
      {adding ? <AddEvidenceForm countryId={c.id} factor={FACTOR_ENUM[factor]} onDone={() => setAdding(false)} /> : null}

      <details open={items.length > 0 && items.length <= 3}>
        <summary className="cursor-pointer text-subhead font-semibold text-accent">Evidence ({items.length})</summary>
        <div className="mt-2">
          <EvidenceList items={items} editable={editable} />
        </div>
      </details>
    </Card>
  );
}

function AddEvidenceForm({ countryId, factor, profileField, candidateId, onDone }: { countryId: string; factor: 'SEVERITY' | 'NETWORK' | 'ABILITY_TO_PAY' | 'EASE_OF_ENTRY' | 'COVERAGE' | 'PROFILE'; profileField?: ProfileField; candidateId?: string; onDone: () => void }) {
  const [claim, setClaim] = useState('');
  const [url, setUrl] = useState('');
  const a = useAction();
  return (
    <div className="space-y-2 rounded-lg bg-surface-2 p-3">
      <label className="block space-y-1">
        <span className="block px-1 text-footnote font-medium text-label-2">What does it show?</span>
        <textarea rows={2} value={claim} onChange={(e) => setClaim(e.target.value)} className={areaCls} />
      </label>
      <label className="block space-y-1">
        <span className="block px-1 text-footnote font-medium text-label-2">Source (web address)</span>
        <input type="url" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} className={cn(areaCls, 'min-h-11 py-0')} />
      </label>
      <Button loading={a.pending} disabled={claim.trim().length < 3} onClick={() => a.run(() => addEvidence({ countryId, factor, profileField: profileField ?? null, candidateId: candidateId ?? null, claim, sourceUrl: url || null }), onDone)}>
        Add (confirmed by you)
      </Button>
      <ErrorLine error={a.error} />
    </div>
  );
}

function CoverageCard({ data, editable, running }: { data: CountryData; editable: boolean; running: boolean }) {
  const c = data.country;
  const items = data.evidence.filter((e) => e.factor === 'COVERAGE');
  const a = useAction();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ sigfoxStatus: c.sigfoxStatus, sigfoxOperator: c.sigfoxOperator ?? '', lorawanStatus: c.lorawanStatus, lorawanBand: c.lorawanBand ?? '' });
  return (
    <Card className="space-y-3">
      <h2 className="text-headline font-semibold">Network coverage</h2>
      <CoverageBadge {...c} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-subhead">
        <dt className="text-label-2">Sigfox</dt>
        <dd>
          {STATUS_LABEL[c.sigfoxStatus]}
          {c.sigfoxOperator ? ` · ${c.sigfoxOperator}` : ''}
        </dd>
        <dt className="text-label-2">LoRaWAN</dt>
        <dd>
          {STATUS_LABEL[c.lorawanStatus]}
          {c.lorawanBand ? ` · ${c.lorawanBand}` : ''}
        </dd>
        <dt className="text-label-2">Checked</dt>
        <dd>{c.coverageCheckedAt ? new Date(c.coverageCheckedAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'}</dd>
      </dl>
      <p className="text-caption text-label-2">Rechecked weekly once the country is shortlisted or profiled. A change raises an alert; the stage never changes by itself.</p>
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={running} loading={a.pending} onClick={() => a.run(() => startResearch('COVERAGE_CHECK', c.id))}>
            <Search className="size-4" aria-hidden />
            {running ? 'Checking…' : 'Check now'}
          </Button>
          <Button variant="plain" onClick={() => setEditing((x) => !x)}>
            {editing ? 'Cancel' : 'Set by hand'}
          </Button>
        </div>
      ) : null}
      {editing ? (
        <div className="space-y-2 rounded-lg bg-surface-2 p-3">
          {(['sigfoxStatus', 'lorawanStatus'] as const).map((k) => (
            <label key={k} className="flex items-center justify-between gap-2 text-subhead">
              {k === 'sigfoxStatus' ? 'Sigfox' : 'LoRaWAN'}
              <select value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value as NetworkStatus }))} className={selectCls}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="flex items-center justify-between gap-2 text-subhead">
            Sigfox operator
            <input value={form.sigfoxOperator} onChange={(e) => setForm((f) => ({ ...f, sigfoxOperator: e.target.value }))} className={cn(selectCls, 'w-40')} />
          </label>
          <label className="flex items-center justify-between gap-2 text-subhead">
            LoRaWAN band
            <input value={form.lorawanBand} placeholder="EU868" onChange={(e) => setForm((f) => ({ ...f, lorawanBand: e.target.value }))} className={cn(selectCls, 'w-40')} />
          </label>
          <Button loading={a.pending} onClick={() => a.run(() => updateMarketCountry(c.id, { ...form, sigfoxOperator: form.sigfoxOperator || null, lorawanBand: form.lorawanBand || null }), () => setEditing(false))}>
            Save coverage
          </Button>
        </div>
      ) : null}
      <ErrorLine error={a.error} />
      <details>
        <summary className="cursor-pointer text-subhead font-semibold text-accent">Evidence ({items.length})</summary>
        <div className="mt-2">
          <EvidenceList items={items} editable={editable} />
        </div>
      </details>
    </Card>
  );
}

function ProfileSection({ data, editable, running, evidence }: { data: CountryData; editable: boolean; running: boolean; evidence: CountryData['evidence'] }) {
  const a = useAction();
  const ordered = [...BLOCKER_FIELDS, ...PROFILE_FIELDS.filter((f) => !BLOCKER_FIELDS.includes(f))];
  const proposed = data.profile?.proposed ?? {};
  return (
    <section aria-labelledby="profile-h" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="profile-h" className="text-headline font-semibold">
            Country profile
          </h2>
          <p className="text-footnote text-label-2">The AI proposes each field with sources; you review and save field by field.{data.profile?.updatedByName ? ` Last saved by ${data.profile.updatedByName}.` : ''}</p>
        </div>
        {editable ? (
          <Button variant="secondary" disabled={running} loading={a.pending} onClick={() => a.run(() => startResearch('COUNTRY_PROFILE', data.country.id))}>
            <Sparkles className="size-4" aria-hidden />
            {running ? 'Building…' : data.profile ? 'Rebuild profile' : 'Build profile'}
          </Button>
        ) : null}
      </div>
      <ErrorLine error={a.error} />
      <div className="grid gap-4 md:grid-cols-2">
        {ordered.map((f) => (
          <ProfileField key={f} field={f} countryId={data.country.id} value={data.profile?.[f] ?? null} proposal={proposed[f]?.value ?? null} evidence={evidence.filter((e) => e.factor === 'PROFILE' && e.profileField === f && !e.candidateId)} editable={editable} />
        ))}
      </div>
    </section>
  );
}

function ProfileField({ field, countryId, value, proposal, evidence, editable }: { field: ProfileField; countryId: string; value: string | null; proposal: string | null; evidence: CountryData['evidence']; editable: boolean }) {
  const [draft, setDraft] = useState(value ?? '');
  const a = useAction();
  const blocker = BLOCKER_FIELDS.includes(field);
  return (
    <Card className={cn('space-y-2', blocker && 'border-2 border-caution', field === 'summary' && 'md:col-span-2')}>
      <h3 className="flex items-center gap-1.5 text-subhead font-semibold">
        {blocker ? <AlertTriangle className="size-4 text-caution" aria-hidden /> : null}
        {PROFILE_LABEL[field]}
      </h3>
      {blocker ? <p className="text-caption font-semibold text-caution">Likely blocker for a radio device — check before committing.</p> : null}
      {proposal ? (
        <div className="space-y-1.5 rounded-lg border border-accent/40 bg-accent-soft/40 p-2.5">
          <p className="flex items-center gap-1 text-footnote font-semibold text-accent">
            <Sparkles className="size-3.5" aria-hidden />
            Proposed
          </p>
          <p className="whitespace-pre-wrap text-footnote">{proposal}</p>
          {editable ? (
            <div className="flex flex-wrap gap-1">
              <Button variant="secondary" loading={a.pending} onClick={() => a.run(() => saveProfileField(countryId, field, proposal), () => setDraft(proposal))}>
                Save as is
              </Button>
              <Button variant="plain" onClick={() => setDraft(proposal)}>
                Edit first
              </Button>
              <Button variant="plain" onClick={() => a.run(() => discardProposedField(countryId, field))}>
                Discard
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {editable ? (
        <>
          <textarea rows={field === 'summary' ? 4 : 3} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={PROFILE_LABEL[field]} className={areaCls} placeholder="Not filled in yet" />
          {draft !== (value ?? '') ? (
            <Button variant="secondary" loading={a.pending} onClick={() => a.run(() => saveProfileField(countryId, field, draft))}>
              Save
            </Button>
          ) : null}
        </>
      ) : (
        <p className="whitespace-pre-wrap text-subhead">{value || <span className="text-label-3">Not filled in yet</span>}</p>
      )}
      <ErrorLine error={a.error} />
      {evidence.length ? (
        <details>
          <summary className="cursor-pointer text-footnote font-semibold text-accent">Sources ({evidence.length})</summary>
          <div className="mt-2">
            <EvidenceList items={evidence} editable={editable} />
          </div>
        </details>
      ) : null}
    </Card>
  );
}

export { AddEvidenceForm };
