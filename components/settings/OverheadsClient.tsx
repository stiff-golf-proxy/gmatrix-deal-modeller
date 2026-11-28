'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { endOverheadLine, saveCoverageTarget, saveOpeningBook, saveOverheadLine } from '@/app/actions/coverage';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { formatRand } from '@/lib/format';

type R = { ok: true; message: string } | { ok: false; error: string };
const monthCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body';

function useRun() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<R>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  return { pending, run, feedback: msg ? msg.ok ? <FormNotice>{msg.text}</FormNotice> : <FormError>{msg.text}</FormError> : null };
}

export interface LineRow {
  id: string;
  label: string;
  monthlyAmount: number;
  from: string;
  to: string | null;
}

export function OverheadLines({ lines, editable, currentMonth }: { lines: LineRow[]; editable: boolean; currentMonth: string }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Omit<LineRow, 'id'>>({ label: '', monthlyAmount: 0, from: currentMonth, to: null });
  const { pending, run, feedback } = useRun();
  const live = lines.filter((l) => l.from <= currentMonth && (!l.to || currentMonth <= l.to));
  const total = live.reduce((s, l) => s + l.monthlyAmount, 0);
  return (
    <section className="space-y-1.5">
      <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Monthly overheads</h2>
      <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
        {lines.map((l) => {
          const ended = l.to && l.to < currentMonth;
          return (
            <div key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className={ended ? 'text-label-2 line-through' : ''}>{l.label}</span>
                <span className="block text-footnote text-label-2">
                  From {l.from}
                  {l.to ? ` to ${l.to}` : ''}
                </span>
              </span>
              <span className="num text-subhead">{formatRand(l.monthlyAmount)}</span>
              {editable && !l.to ? (
                <Button variant="plain" disabled={pending} onClick={() => run(() => endOverheadLine(l.id, currentMonth))}>
                  End this month
                </Button>
              ) : null}
            </div>
          );
        })}
        <div className="flex items-center justify-between px-4 py-3 font-semibold">
          <span>This month</span>
          <span className="num">{formatRand(total)}</span>
        </div>
      </div>
      {editable ? (
        adding ? (
          <div className="mt-2 grid gap-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label htmlFor="ol-label" className="mb-1 block px-1 text-footnote font-medium text-label-2">
                Label
              </label>
              <input id="ol-label" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} className={monthCls} />
            </div>
            <NumberField label="Per month" prefix="R" decimals={0} value={draft.monthlyAmount} onChange={(monthlyAmount) => setDraft({ ...draft, monthlyAmount })} />
            <div>
              <label htmlFor="ol-from" className="mb-1 block px-1 text-footnote font-medium text-label-2">
                From
              </label>
              <input id="ol-from" type="month" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className={monthCls} />
            </div>
            <div className="flex gap-2 sm:col-span-4">
              <Button loading={pending} onClick={() => run(() => saveOverheadLine(null, draft), () => setAdding(false))}>
                Add line
              </Button>
              <Button variant="secondary" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="flex min-h-11 items-center gap-2 px-4 text-body text-accent">
            <Plus className="size-4" aria-hidden /> Add an overhead
          </button>
        )
      ) : null}
      <div className="px-4">{feedback}</div>
      <p className="px-4 text-footnote text-label-2">Lines aren’t deleted — end them instead, so the coverage history stays right. A change in amount is a new line from the month it starts.</p>
    </section>
  );
}

export function OpeningBookForm({ initial, editable }: { initial: { monthlyContribution: number; asAt: string; status: 'ESTIMATE' | 'CONFIRMED'; basisNote: string }; editable: boolean }) {
  const [v, setV] = useState(initial);
  const { pending, run, feedback } = useRun();
  return (
    <section className="space-y-1.5">
      <h2 className="flex items-center gap-2 px-4 text-footnote uppercase tracking-[0.02em] text-label-2">
        Opening annuity book {v.status === 'ESTIMATE' ? <Badge tone="caution">Estimate</Badge> : <Badge tone="positive">Confirmed</Badge>}
      </h2>
      <fieldset disabled={!editable} className="grid gap-4 rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:grid-cols-2">
        <NumberField label="Recurring contribution per month" prefix="R" decimals={0} value={v.monthlyContribution} onChange={(monthlyContribution) => setV({ ...v, monthlyContribution })} hint="Existing recurring income not created in this system, e.g. platform fees on the installed base." />
        <div>
          <label htmlFor="ob-asat" className="mb-1 block px-1 text-footnote font-medium text-label-2">
            As at
          </label>
          <input id="ob-asat" type="month" value={v.asAt} onChange={(e) => setV({ ...v, asAt: e.target.value })} className={monthCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="ob-basis" className="mb-1 block px-1 text-footnote font-medium text-label-2">
            How it was worked out
          </label>
          <input id="ob-basis" value={v.basisNote} placeholder="e.g. 2 400 installed units × R300 a year ÷ 12" onChange={(e) => setV({ ...v, basisNote: e.target.value })} className={monthCls} />
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button loading={pending} onClick={() => run(() => saveOpeningBook({ ...v, status: 'ESTIMATE' }))} variant="secondary">
            Save as estimate
          </Button>
          <Button disabled={pending} onClick={() => run(() => saveOpeningBook({ ...v, status: 'CONFIRMED' }), () => setV({ ...v, status: 'CONFIRMED' }))}>
            Save and confirm
          </Button>
        </div>
      </fieldset>
      <div className="px-4">{feedback}</div>
    </section>
  );
}

export function TargetForm({ initial, editable }: { initial: string | null; editable: boolean }) {
  const [v, setV] = useState(initial ?? '');
  const { pending, run, feedback } = useRun();
  return (
    <section className="space-y-1.5">
      <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Target</h2>
      <fieldset disabled={!editable} className="flex flex-wrap items-end gap-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
        <div className="min-w-48 flex-1">
          <label htmlFor="target" className="mb-1 block px-1 text-footnote font-medium text-label-2">
            Reach 100% coverage by
          </label>
          <input id="target" type="month" value={v} onChange={(e) => setV(e.target.value)} className={monthCls} />
        </div>
        <Button loading={pending} onClick={() => run(() => saveCoverageTarget(v || null))}>
          Save
        </Button>
      </fieldset>
      <div className="px-4">{feedback}</div>
    </section>
  );
}
