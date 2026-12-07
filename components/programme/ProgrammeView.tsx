'use client';

import { AlertTriangle, FileText, Info, Pencil, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { saveProgramme } from '@/app/actions/programme';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, Stat } from '@/components/ui/Card';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { formatMonths, formatNumber, formatPercent, formatRand, formatRandCompact } from '@/lib/format';
import { applyOverrides, parseProgramme, runCases, runProgramme, sensitivity, type ProgrammeInput, type ProgrammeResult } from '@/lib/programme';
import { applyWhatIf, isUnchanged, NO_CHANGE, overridesBetween, type WhatIf } from '@/lib/programme/whatif';
import { ARCHETYPES } from '@/lib/programme/schema';
import { GROUP_COLOUR, GROUP_LABEL, STATUS_LABEL, STATUS_TONE, STREAM_TYPE_LABEL } from '@/lib/programme/labels';
import { CaseMap, CashChart, DeploymentChart, InflowMixChart, StatusBar, StreamProfitChart, Tornado, type CashLine, type TornadoMetric } from './charts';
import { ProgrammeEditor } from './ProgrammeEditor';
import { WhatIfDeltas, WhatIfPanel } from './WhatIfPanel';

const CASE_COLOURS = ['var(--series-hardware)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-other)', 'var(--caution)', 'var(--positive)', 'var(--negative)'];

const caseColour = (key: string, i: number) => (key === 'base' ? 'var(--accent)' : CASE_COLOURS[(i - 1 + CASE_COLOURS.length) % CASE_COLOURS.length]!);

function H2({ children, detail }: { children: React.ReactNode; detail?: React.ReactNode }) {
  return (
    <div className="mb-3">
      <h2 className="text-headline font-semibold">{children}</h2>
      {detail ? <p className="mt-0.5 text-footnote text-label-2">{detail}</p> : null}
    </div>
  );
}

export function ProgrammeView({ dealId, initial, editable }: { dealId: string; initial: ProgrammeInput; editable: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [caseKey, setCaseKey] = useState('base');
  const [metric, setMetric] = useState<TornadoMetric>('npv');
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [whatIf, setWhatIf] = useState<WhatIf>(NO_CHANGE);
  const [tuning, setTuning] = useState(false);
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);

  const base = useMemo(() => safeRun(draft), [draft]);
  const cases = useMemo(() => (base.result ? runCases(draft, base.result) : []), [draft, base.result]);
  const view = useMemo(() => {
    if (caseKey === 'base') return base;
    const c = draft.cases.find((x) => x.key === caseKey);
    if (!c) return base;
    try {
      const p = applyOverrides(draft, c.overrides);
      return { programme: p, ...safeRun(p) };
    } catch (e) {
      return { programme: draft, result: null, error: (e as Error).message };
    }
  }, [draft, caseKey, base]);
  // What-if changes sit on top of the case being shown and drive everything below.
  const adjusted = useMemo(() => {
    if (!tuning || isUnchanged(whatIf) || !view.result) return view;
    try {
      const p = applyWhatIf(view.programme ?? draft, whatIf);
      return { ...safeRun(p), programme: p };
    } catch (e) {
      return { programme: view.programme ?? draft, result: null, error: (e as Error).message };
    }
  }, [view, whatIf, tuning, draft]);
  const programme = adjusted.programme ?? draft;
  const r = adjusted.result;

  const keepAsCase = (label: string) => {
    if (!adjusted.programme) return;
    if (draft.cases.length >= 12) return setMessage({ tone: 'error', text: 'A model can hold 12 cases. Remove one in Edit inputs first.' });
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'case';
    let key = slug;
    for (let i = 2; draft.cases.some((c) => c.key === key) || key === 'base'; i++) key = `${slug}-${i}`.slice(0, 40);
    const c = { key, label, description: 'Made with What if.', overrides: overridesBetween(draft, adjusted.programme) };
    try {
      applyOverrides(draft, c.overrides);
    } catch (e) {
      return setMessage({ tone: 'error', text: (e as Error).message });
    }
    setDraft({ ...draft, cases: [...draft.cases, c] });
    setWhatIf(NO_CHANGE);
    setCaseKey(key);
    setMessage({ tone: 'ok', text: `Added the case “${label}”. Save changes to keep it.` });
  };

  const makeTheModel = () => {
    if (!adjusted.programme) return;
    try {
      setDraft(parseProgramme({ ...adjusted.programme, cases: draft.cases }));
    } catch (e) {
      return setMessage({ tone: 'error', text: (e as Error).message });
    }
    setWhatIf(NO_CHANGE);
    setCaseKey('base');
    setMessage({ tone: 'ok', text: 'The model now uses these settings. Save changes to keep them, or Discard to go back.' });
  };
  const levers = useMemo(() => (r ? sensitivity(programme) : []), [programme, r]);

  const save = () =>
    start(async () => {
      const res = await saveProgramme(dealId, draft);
      if (res.ok) {
        setSaved(draft);
        setMessage({ tone: 'ok', text: res.data && res.data.version > 1 ? `Saved (version ${res.data.version}).` : 'Saved.' });
        router.refresh();
      } else setMessage({ tone: 'error', text: res.error });
    });

  return (
    <div className="space-y-6 pb-16">
      {/* Headline, case picker, edit controls */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{ARCHETYPES[draft.archetype]}</Badge>
              {r && r.metrics.confidence.cost.CONFIRMED < 0.5 ? <Badge tone="caution">Mostly assumed costs</Badge> : null}
            </div>
            {draft.headline ? <p className="text-body [text-wrap:pretty]">{draft.headline}</p> : null}
            {draft.sources.length ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote text-label-2">
                <FileText className="size-3.5" aria-hidden />
                {draft.sources.join(' · ')}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={tuning ? 'primary' : 'secondary'} onClick={() => setTuning((v) => !v)} aria-expanded={tuning}>
              <SlidersHorizontal className="size-4" aria-hidden /> What if
            </Button>
          {editable ? (
            <>
              {dirty ? (
                <>
                  <Button variant="plain" onClick={() => setDraft(saved)} disabled={pending}>
                    <RotateCcw className="size-4" aria-hidden /> Discard
                  </Button>
                  <Button onClick={save} loading={pending}>
                    <Save className="size-4" aria-hidden /> Save changes
                  </Button>
                </>
              ) : null}
              <Button variant="secondary" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
                <Pencil className="size-4" aria-hidden /> {editing ? 'Hide inputs' : 'Edit inputs'}
              </Button>
            </>
          ) : null}
          </div>
        </div>
        {message ? (
          <p role="status" className={cn('mt-3 text-footnote', message.tone === 'error' ? 'text-negative' : 'text-positive')}>
            {message.text}
          </p>
        ) : null}
        {dirty ? <p className="mt-3 text-footnote text-caution">Showing unsaved changes. Every figure below already reflects them.</p> : null}
      </Card>

      {editing && editable ? <ProgrammeEditor value={draft} onChange={setDraft} /> : null}

      {cases.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Case shown">
          <span className="mr-1 text-footnote font-medium text-label-2">Showing</span>
          {cases.map((c) => (
            <button
              key={c.key}
              role="radio"
              aria-checked={caseKey === c.key}
              onClick={() => setCaseKey(c.key)}
              className={cn('min-h-9 rounded-full px-3 text-footnote font-semibold transition-colors', caseKey === c.key ? 'bg-accent text-accent-text' : 'bg-surface-2 text-label hover:bg-separator')}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : null}

      {tuning && view.result ? (
        <>
          <WhatIfDeltas before={view.result} after={adjusted.result} />
          <WhatIfPanel
            programme={view.programme ?? draft}
            adjusted={programme}
            before={view.result}
            after={adjusted.result}
            value={whatIf}
            onChange={setWhatIf}
            onClose={() => {
              setTuning(false);
              setWhatIf(NO_CHANGE);
            }}
            onSaveCase={keepAsCase}
            onApply={makeTheModel}
            canSave={editable}
          />
        </>
      ) : null}

      {adjusted.error || !r ? (
        <Card>
          <p className="flex items-center gap-2 text-negative">
            <AlertTriangle className="size-4" aria-hidden /> {adjusted.error ?? 'This programme cannot be calculated.'}
          </p>
        </Card>
      ) : (
        <Results programme={programme} r={r} />
      )}

      {r ? (
        <>
          <Card>
            <H2 detail="Each case changes one or more inputs from the base case. Right is more cash tied up; up is more profit over the horizon. Pick a case above to see the whole page for it.">Cases compared</H2>
            <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
              <CaseMap points={cases.flatMap((c, i) => (c.summary ? [{ key: c.key, label: c.label, peakFunding: c.summary.peakFunding, cashProfit: c.summary.cashProfit, colour: caseColour(c.key, i), base: c.key === 'base' }] : []))} />
              <div className="overflow-x-auto">
                <table className="w-full text-footnote">
                  <thead className="text-left text-label-2">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Case</th>
                      <th className="py-2 pr-3 text-right font-medium">Cash profit</th>
                      <th className="py-2 pr-3 text-right font-medium">Peak funding</th>
                      <th className="py-2 pr-3 text-right font-medium">Break-even</th>
                      <th className="py-2 text-right font-medium">NPV</th>
                    </tr>
                  </thead>
                  <tbody className="[&>tr]:border-t [&>tr]:border-separator">
                    {cases.map((c, i) => (
                      <tr key={c.key} className={cn('cursor-pointer hover:bg-surface-2', caseKey === c.key && 'bg-accent-soft')} onClick={() => setCaseKey(c.key)}>
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-2 font-medium">
                            <span className="size-2.5 shrink-0 rounded-full" style={{ background: caseColour(c.key, i) }} aria-hidden />
                            {c.label}
                          </div>
                          {c.key !== 'base' && c.description ? <div className="text-caption text-label-2">{c.description}</div> : null}
                          {c.error ? <div className="text-caption text-negative">{c.error}</div> : null}
                        </td>
                        <td className="num py-2 pr-3 text-right">{c.summary ? formatRand(c.summary.cashProfit) : '—'}</td>
                        <td className="num py-2 pr-3 text-right">{c.summary ? (c.summary.peakFunding > 0 ? `${formatRand(c.summary.peakFunding)} · M${c.summary.peakMonth}` : 'None') : '—'}</td>
                        <td className="num py-2 pr-3 text-right">{c.summary ? (c.summary.breakevenMonth === null ? 'Not reached' : c.summary.peakFunding > 0 ? `M${c.summary.breakevenMonth}` : 'Never negative') : '—'}</td>
                        <td className="num py-2 text-right">{c.summary ? formatRand(c.summary.npv) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <H2 detail="One lever at a time, from the case shown. Green helps, red hurts. Cost levers hold prices where they are.">What moves the answer</H2>
              <SegmentedControl<TornadoMetric>
                label="Measure"
                value={metric}
                onChange={setMetric}
                segments={[
                  { value: 'npv', label: 'NPV' },
                  { value: 'cashProfit', label: 'Cash profit' },
                  { value: 'peakFunding', label: 'Peak funding' },
                ]}
              />
            </div>
            <Tornado levers={levers} metric={metric} base={metric === 'npv' ? r.metrics.npv : metric === 'cashProfit' ? r.totals.cashProfit : r.metrics.peakFunding} />
          </Card>

          <StreamsTable r={r} />

          {programme.assumptions.length ? (
            <Card>
              <H2 detail="What the figures rest on. Confirm the high-impact assumed items before the deal goes to a funder or for approval.">Assumptions and risks</H2>
              <ul className="divide-y divide-separator">
                {[...programme.assumptions]
                  .sort((a, b) => rank(a.impact) - rank(b.impact) || rank2(a.status) - rank2(b.status))
                  .map((a) => (
                    <li key={a.label} className="grid gap-1 py-2.5 md:grid-cols-[minmax(0,14rem)_minmax(0,12rem)_1fr] md:gap-4">
                      <div className="font-medium">{a.label}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-footnote">
                        <Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                        <span className={cn('rounded-full px-2 py-0.5 text-caption font-semibold', a.impact === 'HIGH' ? 'bg-negative-soft text-negative' : a.impact === 'MEDIUM' ? 'bg-caution-soft text-caution' : 'bg-surface-2 text-label-2')}>{a.impact.toLowerCase()} impact</span>
                      </div>
                      <div className="text-footnote">
                        <span className="font-medium">{a.value}</span>
                        {a.note ? <span className="text-label-2"> — {a.note}</span> : null}
                      </div>
                    </li>
                  ))}
              </ul>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

const rank = (i: string) => (i === 'HIGH' ? 0 : i === 'MEDIUM' ? 1 : 2);
const rank2 = (s: string) => (s === 'TBC' ? 0 : s === 'ASSUMED' ? 1 : 2);

function safeRun(p: ProgrammeInput): { programme?: ProgrammeInput; result: ProgrammeResult | null; error?: string } {
  try {
    return { programme: p, result: runProgramme(p) };
  } catch (e) {
    return { programme: p, result: null, error: (e as Error).message };
  }
}

function Results({ programme, r }: { programme: ProgrammeInput; r: ProgrammeResult }) {
  const m = r.metrics;
  const hasGates = r.riskCumulative !== null;
  const lines: CashLine[] = [{ id: 'programme', name: 'Whole programme', colour: 'var(--accent)', values: r.cumulative, emphasis: true }];
  if (r.book) lines.push({ id: 'book', name: 'Rental book (hardware we fund)', colour: 'var(--series-3)', values: r.book.cumulative });
  if (hasGates) lines.push({ id: 'risk', name: `Risk-weighted (${formatPercent(m.probability, 0)} through every gate)`, colour: 'var(--series-other)', values: r.riskCumulative!, dashed: true });
  const markers = [...programme.gates.map((g) => ({ month: g.month, label: g.label + (g.probabilityPct !== undefined ? ` (${g.probabilityPct}%)` : ''), kind: 'gate' as const })), ...programme.milestones.map((x) => ({ month: x.month, label: x.label, kind: 'milestone' as const }))].sort((a, b) => a.month - b.month);
  const peakSource = r.book && r.book.peakFunding > m.peakFunding ? { v: r.book.peakFunding, mo: r.book.peakMonth, label: 'Rental book peak' } : { v: m.peakFunding, mo: m.peakMonth, label: 'Peak' };
  const W = r.windowMonths;

  return (
    <>
      {r.warnings.length ? (
        <div className="rounded-[var(--radius-card)] bg-caution-soft px-4 py-3 text-subhead">
          {r.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-caution" aria-hidden /> {w}
            </p>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <Stat label={`Revenue over ${r.horizon} months`} value={formatRandCompact(r.totals.revenue)} detail={`${formatRandCompact(r.totals.revenueWindow)} in the first ${W}`} />
        </Card>
        <Card>
          <Stat label="Gross profit" value={formatRandCompact(r.totals.gp)} detail={`${formatPercent(r.totals.gm)} margin, before funding`} tone={r.totals.gp < 0 ? 'negative' : undefined} />
        </Card>
        <Card>
          <Stat label="Cash profit after funding" value={formatRandCompact(r.totals.cashProfit)} detail={`${formatRandCompact(r.totals.cashProfitWindow)} by month ${W}`} tone={r.totals.cashProfit < 0 ? 'negative' : 'positive'} />
        </Card>
        <Card>
          {m.peakFunding > 0 ? (
            <Stat label="Peak funding needed" value={formatRandCompact(m.peakFunding)} detail={`Month ${m.peakMonth} · ${m.breakevenMonth === null ? 'never recovers' : `positive from month ${m.breakevenMonth}`}`} tone="caution" />
          ) : (
            <Stat label="Peak funding needed" value="None" detail={`Lowest balance ${formatRandCompact(m.lowestBalance)}: self-funding`} tone="positive" />
          )}
        </Card>
        <Card>
          <Stat label={`NPV at ${programme.discountRatePct}%`} value={formatRandCompact(m.npv)} detail={m.irr === null ? 'IRR n/a: no net investment' : `IRR ${m.irr > 10 ? '> 1 000%' : formatPercent(m.irr, 0)} a year`} tone={m.npv < 0 ? 'negative' : undefined} />
        </Card>
        <Card>
          {hasGates ? (
            <Stat label="Risk-weighted NPV" value={formatRandCompact(m.riskNpv)} detail={`${formatPercent(m.probability, 0)} chance through every gate`} tone={m.riskNpv < 0 ? 'negative' : undefined} />
          ) : (
            <Stat label="Recurring share of revenue" value={formatPercent(m.recurringShare, 0)} detail={`Peak ${formatRandCompact(m.peakMrr)} a month`} />
          )}
        </Card>
        <Card className="col-span-2">
          <div className="space-y-3">
            <StatusBar shares={m.confidence.cost} label="Direct cost basis" />
            <StatusBar shares={m.confidence.revenue} label="Price basis" />
          </div>
        </Card>
      </div>

      <Card>
        <H2 detail={r.book ? 'The rental book is the hardware G Matrix carries on rentals, after bad debt, warranty and funding cost. The whole programme adds development, sales, services and fees.' : 'Cumulative cash after every cost and the funding cost. Below zero is cash G Matrix has to find.'}>Cash over time</H2>
        <CashChart lines={lines} markers={markers} peak={peakSource.v > 0 && peakSource.mo ? { month: peakSource.mo, value: -peakSource.v, label: `${peakSource.label} ${formatRandCompact(peakSource.v)}` } : null} />
        {r.book ? (
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-separator pt-4 text-footnote md:grid-cols-5">
            <Fact label="Hardware funded" value={formatRand(r.book.hardwareFunded)} />
            <Fact label="Rental book peak" value={r.book.peakFunding > 0 ? `${formatRand(r.book.peakFunding)} · M${r.book.peakMonth}` : 'None'} />
            <Fact label="Back in the black" value={r.book.breakevenMonth ? `Month ${r.book.breakevenMonth}` : 'Not within horizon'} />
            <Fact label={`Book profit, first ${W} months`} value={formatRand(r.book.profitWindow)} />
            <Fact label="Book profit, full life" value={`${formatRand(r.book.profitLife)}${r.book.irr !== null ? ` · IRR ${formatPercent(r.book.irr, 0)}` : ''}`} />
          </dl>
        ) : null}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <H2 detail="Cash received, stacked by the kind of revenue. Shows when the money lands, not just how much.">Where the cash comes from</H2>
          <InflowMixChart inflowByGroup={r.inflowByGroup} horizon={r.horizon} />
        </Card>
        <Card>
          <H2 detail={`Over ${r.horizon} months, after direct costs and allowances.`}>Gross profit by stream</H2>
          <StreamProfitChart streams={r.streams} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <H2 detail={programme.rollout.phases.map((p) => `${p.label}: M${p.startMonth}${p.endMonth !== p.startMonth ? `–${p.endMonth}` : ''}`).join(' · ')}>Rollout ({formatNumber(m.units)} {programme.rollout.unitLabel})</H2>
          <DeploymentChart deployed={r.deployed} installed={r.installed} unitLabel={programme.rollout.unitLabel} />
        </Card>
        {r.unitEconomics ? <UnitEconomicsCard u={r.unitEconomics} /> : null}
      </div>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label-2">{label}</dt>
      <dd className="num font-semibold">{value}</dd>
    </div>
  );
}

function UnitEconomicsCard({ u }: { u: NonNullable<ProgrammeResult['unitEconomics']> }) {
  const unit = u.unitLabel.replace(/s$/, '');
  const rows: { label: string; buy: number | null; rent: number | null; strong?: boolean }[] = [
    { label: 'Hardware revenue', buy: u.buy?.price ?? null, rent: u.rent?.revenue ?? null },
    { label: 'Hardware cost', buy: u.buy ? -u.buy.cost : null, rent: u.rent ? -u.rent.cost : null },
    { label: 'Bad debt and warranty', buy: u.buy ? 0 : null, rent: u.rent ? -u.rent.allowances : null },
    { label: 'Hardware profit', buy: u.buy?.gp ?? null, rent: u.rent?.gp ?? null, strong: true },
  ];
  const max = Math.max(1, u.buy?.gp ?? 0, u.rent?.gp ?? 0);
  return (
    <Card>
      <H2 detail={u.rent ? `Renting earns more per ${unit} but the cash arrives monthly over ${u.rent.term} months, and G Matrix carries the hardware and the credit risk.` : `What one ${unit} earns.`}>One {unit}: {u.buy && u.rent ? 'buy or rent' : 'unit economics'}</H2>
      {u.buy || u.rent ? (
        <>
          <div className="space-y-2">
            {u.buy ? <Bar label="Buy outright" value={u.buy.gp} max={max} colour="var(--series-hardware)" detail={`${formatPercent(u.buy.margin)} margin, cash before delivery`} /> : null}
            {u.rent ? <Bar label={`Rent ${formatRand(u.rent.monthly, 2)} × ${u.rent.term}`} value={u.rent.gp} max={max} colour="var(--series-3)" detail={`Cost back in ${u.rent.recoveryMonths ?? '—'} months · ${u.rent.cashMultiple ? `${u.rent.cashMultiple.toFixed(2)}× cash` : ''}`} /> : null}
          </div>
          <table className="mt-4 w-full text-footnote">
            <thead className="text-label-2">
              <tr>
                <th className="py-1 text-left font-medium">Per {unit}</th>
                {u.buy ? <th className="py-1 text-right font-medium">Buy</th> : null}
                {u.rent ? <th className="py-1 text-right font-medium">Rent</th> : null}
              </tr>
            </thead>
            <tbody className="[&>tr]:border-t [&>tr]:border-separator">
              {rows.map((row) => (
                <tr key={row.label} className={row.strong ? 'font-semibold' : undefined}>
                  <td className="py-1.5">{row.label}</td>
                  {u.buy ? <td className="num py-1.5 text-right">{row.buy === null ? '—' : formatRand(row.buy, 2)}</td> : null}
                  {u.rent ? <td className="num py-1.5 text-right">{row.rent === null ? '—' : formatRand(row.rent, 2)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {u.recurringGpPerUnit ? (
        <p className="mt-3 flex items-start gap-2 text-footnote text-label-2">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Per-unit services add {formatRand(u.recurringMonthlyPerUnit, 2)} a month in revenue and {formatRand(u.recurringGpPerUnit, 2)} gross profit per {unit} over their term, either way.
        </p>
      ) : null}
    </Card>
  );
}

function Bar({ label, value, max, colour, detail }: { label: string; value: number; max: number; colour: string; detail: string }) {
  return (
    <div>
      <div className="flex justify-between text-footnote">
        <span className="font-medium">{label}</span>
        <span className="num font-semibold">{formatRand(value, 2)}</span>
      </div>
      <div className="mt-1 h-3 rounded-full bg-surface-2">
        <div className="h-3 rounded-full" style={{ width: `${Math.max(2, (Math.max(0, value) / max) * 100)}%`, background: colour }} />
      </div>
      <div className="mt-0.5 text-caption text-label-2">{detail}</div>
    </div>
  );
}

function StreamsTable({ r }: { r: ProgrammeResult }) {
  return (
    <Card className="overflow-x-auto">
      <H2 detail="Unit price and cost are per unit (per month for rent and fixed fees, per year or month for services). Totals are over the horizon.">Revenue streams</H2>
      <table className="w-full min-w-[820px] text-footnote">
        <thead className="text-left text-label-2">
          <tr>
            <th className="py-2 pr-3 font-medium">Stream</th>
            <th className="py-2 pr-3 text-right font-medium">Units</th>
            <th className="py-2 pr-3 text-right font-medium">Unit cost</th>
            <th className="py-2 pr-3 text-right font-medium">Unit price</th>
            <th className="py-2 pr-3 text-right font-medium">Revenue</th>
            <th className="py-2 pr-3 text-right font-medium">Cost</th>
            <th className="py-2 pr-3 text-right font-medium">Gross profit</th>
            <th className="py-2 text-right font-medium">Margin</th>
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-separator">
          {r.streams.map((s) => (
            <tr key={s.key} className={cn(!s.enabled && 'text-label-3')}>
              <td className="py-2 pr-3">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: GROUP_COLOUR[s.group] }} aria-hidden />
                  <span className="font-medium">{s.label}</span>
                </div>
                <div className="pl-[18px] text-caption text-label-2">
                  {GROUP_LABEL[s.group]} · {STREAM_TYPE_LABEL[s.type]}
                  {!s.enabled ? ' · off in this case' : s.billing === 'BUNDLED' ? ' · cost only (price bundled)' : ''}
                </div>
              </td>
              <td className="num py-2 pr-3 text-right">{s.units ? formatNumber(s.units) : '—'}</td>
              <td className="py-2 pr-3 text-right">
                <div className="num">{formatRand(s.unitCost, 2)}</div>
                <StatusDot status={s.costStatus} />
              </td>
              <td className="py-2 pr-3 text-right">
                <div className="num">{formatRand(s.unitPrice, 2)}</div>
                <StatusDot status={s.priceStatus} />
              </td>
              <td className="num py-2 pr-3 text-right">{formatRand(s.revenue)}</td>
              <td className="num py-2 pr-3 text-right">{formatRand(s.cost)}</td>
              <td className={cn('num py-2 pr-3 text-right font-semibold', s.gp < 0 && 'text-negative')}>{formatRand(s.gp)}</td>
              <td className="num py-2 text-right">{formatPercent(s.gm)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-2 pr-3">Total, before funding cost of {formatRand(r.totals.fundingCost)}</td>
            <td />
            <td />
            <td />
            <td className="num py-2 pr-3 text-right">{formatRand(r.totals.revenue)}</td>
            <td className="num py-2 pr-3 text-right">{formatRand(r.totals.cost)}</td>
            <td className="num py-2 pr-3 text-right">{formatRand(r.totals.gp)}</td>
            <td className="num py-2 text-right">{formatPercent(r.totals.gm)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-caption text-label-2">{formatMonths(r.horizon)} horizon.</p>
    </Card>
  );
}

function StatusDot({ status }: { status: 'CONFIRMED' | 'ASSUMED' | 'TBC' }) {
  const cls = status === 'CONFIRMED' ? 'text-positive' : status === 'ASSUMED' ? 'text-caution' : 'text-negative';
  return <div className={cn('text-caption font-medium', cls)}>{STATUS_LABEL[status]}</div>;
}
