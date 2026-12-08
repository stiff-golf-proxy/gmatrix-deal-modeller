'use client';

import { ExternalLink, Mail, Plus, Sparkles, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { addCandidate, convertCandidate, saveCandidate, sendIntroEmail, setCandidateStatus, startResearch, type CandidateInput } from '@/app/actions/research';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cn } from '@/components/ui/cn';
import { canConvert, moveBlocker, type CandidateStatus } from '@/lib/research/candidates';
import { FIT_FIELDS, FIT_LABEL, fitScore, type FitField } from '@/lib/research/fit';
import type { CandidateView, CountryData } from '@/lib/research/load';
import { CATEGORIES } from '@/lib/research/schemas';
import { ErrorLine, EvidenceList, scoreText, useAction } from './shared';

const areaCls = 'block w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3.5 py-2.5 text-body text-label focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-soft';
const inputCls = 'block min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3.5 text-body text-label focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-soft';
const labelCls = 'block px-1 text-footnote font-medium text-label-2';

export const CATEGORY_LABEL: Record<string, string> = {
  SECURITY_INTEGRATOR: 'Security integrator',
  IOT_TELEMETRY: 'IoT / telemetry',
  SIGFOX_PARTNER: 'Sigfox partner',
  LORAWAN_PARTNER: 'LoRaWAN partner',
  UTILITY_CONTRACTOR: 'Utility contractor',
  OTHER: 'Other',
};
const STATUS_LABEL: Record<CandidateStatus, string> = { FOUND: 'Found', QUALIFIED: 'Qualified', APPROVED: 'Approved', REJECTED: 'Rejected', CONVERTED: 'Reseller' };
const STATUS_TONE: Record<CandidateStatus, 'positive' | 'caution' | 'neutral' | 'negative'> = { FOUND: 'neutral', QUALIFIED: 'caution', APPROVED: 'positive', REJECTED: 'negative', CONVERTED: 'positive' };
const ORDER: CandidateStatus[] = ['APPROVED', 'QUALIFIED', 'FOUND', 'CONVERTED', 'REJECTED'];

export function CandidatesSection({ data, editable, isRunning }: { data: CountryData; editable: boolean; isRunning: (type: string, candidateId?: string) => boolean }) {
  const c = data.country;
  const canSearch = c.shortlisted || c.stage !== 'CANDIDATE';
  const search = useAction();
  const add = useAction();
  const [name, setName] = useState('');
  const [site, setSite] = useState('');
  const sorted = [...data.candidates].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (b.fitScore ?? -1) - (a.fitScore ?? -1));
  return (
    <section aria-labelledby="cands-h" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="cands-h" className="text-headline font-semibold">
            Reseller candidates <span className="font-normal text-label-2">({data.candidates.length})</span>
          </h2>
          <p className="text-footnote text-label-2">Companies already selling to cable owners. Resellers pay upfront, so size and financial strength matter. You score fit, approve the email and decide who becomes a reseller.</p>
        </div>
        {editable ? (
          <Button variant="secondary" disabled={!canSearch || isRunning('FIND_RESELLERS')} loading={search.pending} onClick={() => search.run(() => startResearch('FIND_RESELLERS', c.id))}>
            <Sparkles className="size-4" aria-hidden />
            {isRunning('FIND_RESELLERS') ? 'Searching…' : 'Find resellers'}
          </Button>
        ) : null}
      </div>
      {!canSearch ? <p className="text-footnote text-label-2">Shortlist the country to search for resellers.</p> : null}
      <ErrorLine error={search.error} />

      {sorted.length ? (
        <ul className="space-y-3">
          {sorted.map((k) => (
            <li key={k.id}>
              <CandidateCard k={k} data={data} editable={editable} running={isRunning('CANDIDATE_PROFILE', k.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <p className="text-subhead text-label-2">No candidates yet.{canSearch ? ' Use “Find resellers”, or add one you know.' : ''}</p>
        </Card>
      )}

      {editable ? (
        <Card className="space-y-2">
          <h3 className="text-subhead font-semibold">Add a candidate you know</h3>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input aria-label="Company name" placeholder="Company name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            <input aria-label="Website" placeholder="Website (optional)" inputMode="url" value={site} onChange={(e) => setSite(e.target.value)} className={inputCls} />
            <Button
              disabled={name.trim().length < 2}
              loading={add.pending}
              onClick={() =>
                add.run(
                  () => addCandidate(c.id, { companyName: name, website: site || null }),
                  () => {
                    setName('');
                    setSite('');
                  },
                )
              }
            >
              <Plus className="size-4" aria-hidden />
              Add
            </Button>
          </div>
          <ErrorLine error={add.error} />
        </Card>
      ) : null}
    </section>
  );
}

function CandidateCard({ k, data, editable, running }: { k: CandidateView; data: CountryData; editable: boolean; running: boolean }) {
  const [open, setOpen] = useState(k.status === 'FOUND' || k.status === 'QUALIFIED');
  const [form, setForm] = useState<CandidateInput>({
    companyName: k.companyName,
    website: k.website ?? '',
    contactEmail: k.contactEmail ?? '',
    category: k.category,
    sectors: k.sectors,
    fitSectors: k.fitSectors,
    fitInstall: k.fitInstall,
    fitFinance: k.fitFinance,
    fitNetwork: k.fitNetwork,
    profileSummary: k.profileSummary ?? '',
    introEmail: k.introEmail ?? '',
  });
  const a = useAction();
  const locked = k.status === 'CONVERTED' || !editable;
  const evidence = data.evidence.filter((e) => e.candidateId === k.id);
  const liveFit = fitScore(form, data.fitWeights);
  const dirty =
    form.companyName !== k.companyName ||
    (form.website ?? '') !== (k.website ?? '') ||
    (form.contactEmail ?? '') !== (k.contactEmail ?? '') ||
    form.category !== k.category ||
    form.sectors.join('|') !== k.sectors.join('|') ||
    FIT_FIELDS.some((f) => form[f] !== k[f]) ||
    (form.profileSummary ?? '') !== (k.profileSummary ?? '') ||
    (form.introEmail ?? '') !== (k.introEmail ?? '');
  const move = (to: Exclude<CandidateStatus, 'CONVERTED'>) => a.run(() => setCandidateStatus(k.id, to));
  const blocked = (to: CandidateStatus) => moveBlocker(k, to);
  const setFit = (f: FitField, v: string) => setForm((x) => ({ ...x, [f]: v.trim() === '' ? null : Math.min(10, Math.max(0, Number(v))) }));

  return (
    <Card className={cn('space-y-3', k.status === 'REJECTED' && 'opacity-70')}>
      <div className="flex flex-wrap items-start gap-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block text-headline font-semibold">{k.companyName}</span>
          <span className="block text-footnote text-label-2">
            {CATEGORY_LABEL[k.category]}
            {k.sectors.length ? ` · ${k.sectors.join(', ')}` : ''}
          </span>
        </button>
        <div className="flex items-center gap-2">
          <span className="text-right">
            <span className="num block text-headline font-semibold">{scoreText(k.fitScore)}</span>
            <span className="block text-caption text-label-2">fit</span>
          </span>
          <Badge tone={STATUS_TONE[k.status]}>{STATUS_LABEL[k.status]}</Badge>
        </div>
      </div>
      {k.website ? (
        <a href={/^https?:\/\//.test(k.website) ? k.website : `https://${k.website}`} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-footnote text-accent hover:underline">
          <ExternalLink className="size-3.5" aria-hidden />
          {k.website}
        </a>
      ) : null}
      {k.status === 'CONVERTED' && k.resellerId ? (
        <Link href={`/resellers/${k.resellerId}`} className="block text-subhead font-semibold text-accent hover:underline">
          Open the reseller record →
        </Link>
      ) : null}

      {open ? (
        <div className="space-y-4 border-t border-separator pt-3">
          {editable && k.status !== 'CONVERTED' ? (
            <Button variant="secondary" disabled={running || k.status === 'APPROVED'} loading={a.pending} onClick={() => a.run(() => startResearch('CANDIDATE_PROFILE', data.country.id, k.id))}>
              <Sparkles className="size-4" aria-hidden />
              {running ? 'Drafting…' : k.profileSummary ? 'Redraft profile and email' : 'Draft profile and email'}
            </Button>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1">
              <span className={labelCls}>Company name</span>
              <input disabled={locked} value={form.companyName} onChange={(e) => setForm((x) => ({ ...x, companyName: e.target.value }))} className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className={labelCls}>Website</span>
              <input disabled={locked} inputMode="url" value={form.website ?? ''} onChange={(e) => setForm((x) => ({ ...x, website: e.target.value }))} className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className={labelCls}>Category</span>
              <select disabled={locked} value={form.category} onChange={(e) => setForm((x) => ({ ...x, category: e.target.value as CandidateInput['category'] }))} className={inputCls}>
                {CATEGORIES.map((v) => (
                  <option key={v} value={v}>
                    {CATEGORY_LABEL[v]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className={labelCls}>Sectors served (comma-separated)</span>
              <input disabled={locked} value={form.sectors.join(', ')} onChange={(e) => setForm((x) => ({ ...x, sectors: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }))} className={inputCls} />
            </label>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-subhead font-semibold">
              Fit (0–10, your scores) <span className="num ml-1 font-normal text-label-2">→ {scoreText(liveFit)}</span>
            </legend>
            <div className="grid gap-2 md:grid-cols-2">
              {FIT_FIELDS.map((f) => {
                const s = k.suggestedFit[f];
                return (
                  <div key={f} className="rounded-lg bg-surface-2 p-2.5">
                    <label className="flex items-center justify-between gap-2 text-subhead">
                      <span>{FIT_LABEL[f]}</span>
                      <input disabled={locked} type="number" inputMode="decimal" min={0} max={10} step={0.5} value={form[f] ?? ''} onChange={(e) => setFit(f, e.target.value)} className="num min-h-11 w-20 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-2 text-right" />
                    </label>
                    {s ? (
                      <p className="mt-1 text-caption text-label-2">
                        <span className="font-semibold text-accent">AI suggests {scoreText(s.score)}</span> — {s.reasoning}{' '}
                        {!locked && form[f] !== s.score ? (
                          <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setForm((x) => ({ ...x, [f]: s.score }))}>
                            Use
                          </button>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </fieldset>

          <label className="block space-y-1">
            <span className={labelCls}>Company profile</span>
            <textarea disabled={locked} rows={3} value={form.profileSummary ?? ''} onChange={(e) => setForm((x) => ({ ...x, profileSummary: e.target.value }))} className={areaCls} />
          </label>
          <div className="grid gap-3 md:grid-cols-[1fr_16rem]">
            <label className="block space-y-1">
              <span className={labelCls}>Intro email (a person edits and approves before anything is sent)</span>
              <textarea disabled={locked} rows={7} value={form.introEmail ?? ''} onChange={(e) => setForm((x) => ({ ...x, introEmail: e.target.value }))} className={areaCls} />
            </label>
            <label className="block space-y-1">
              <span className={labelCls}>Send to</span>
              <input disabled={locked} type="email" inputMode="email" value={form.contactEmail ?? ''} onChange={(e) => setForm((x) => ({ ...x, contactEmail: e.target.value }))} className={inputCls} />
              {k.introSentAt ? <span className="block px-1 text-caption text-positive">Sent {new Date(k.introSentAt).toLocaleDateString('en-ZA')}</span> : null}
            </label>
          </div>

          {editable && k.status !== 'CONVERTED' ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={dirty ? 'primary' : 'secondary'} disabled={!dirty} loading={a.pending} onClick={() => a.run(() => saveCandidate(k.id, form))}>
                Save
              </Button>
              {k.status === 'FOUND' ? (
                <Button variant="secondary" disabled={dirty || !!blocked('QUALIFIED')} title={blocked('QUALIFIED') ?? undefined} onClick={() => move('QUALIFIED')}>
                  Mark qualified
                </Button>
              ) : null}
              {k.status === 'QUALIFIED' ? (
                <Button variant="secondary" disabled={dirty || !!blocked('APPROVED')} title={blocked('APPROVED') ?? undefined} onClick={() => move('APPROVED')}>
                  Approve profile and email
                </Button>
              ) : null}
              {k.status === 'APPROVED' ? (
                <Button variant="secondary" disabled={dirty || !!k.introSentAt || !k.contactEmail} onClick={() => a.run(() => sendIntroEmail(k.id))}>
                  <Mail className="size-4" aria-hidden />
                  {k.introSentAt ? 'Email sent' : 'Send intro email'}
                </Button>
              ) : null}
              {canConvert(k.status) ? (
                <Button disabled={dirty} onClick={() => a.run(() => convertCandidate(k.id))}>
                  <UserPlus className="size-4" aria-hidden />
                  Add to resellers
                </Button>
              ) : null}
              {k.status === 'APPROVED' ? (
                <Button variant="plain" onClick={() => move('QUALIFIED')}>
                  Withdraw approval
                </Button>
              ) : null}
              {k.status === 'REJECTED' ? (
                <Button variant="plain" onClick={() => move('FOUND')}>
                  Reopen
                </Button>
              ) : (
                <Button variant="destructive" onClick={() => move('REJECTED')}>
                  Reject
                </Button>
              )}
            </div>
          ) : null}
          {editable && k.status === 'FOUND' && blocked('QUALIFIED') ? <p className="text-caption text-label-2">{blocked('QUALIFIED')}</p> : null}
          <ErrorLine error={a.error} />

          {evidence.length ? (
            <details>
              <summary className="cursor-pointer text-footnote font-semibold text-accent">Sources ({evidence.length})</summary>
              <div className="mt-2">
                <EvidenceList items={evidence} editable={editable} />
              </div>
            </details>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
