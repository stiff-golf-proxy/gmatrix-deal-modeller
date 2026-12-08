'use client';

import { CalendarClock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { updatePipelineDetails } from '@/app/actions/pipeline';
import { FormError } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';

export interface PipelineInfo {
  expectedCloseDate: string | null;
  probabilityPct: number | null;
  stageDefaultPct: number;
  nextAction: string | null;
  nextActionDue: string | null;
}

const inputCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';
const label = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) : 'no date');

/** Close date, probability override and next action — pipeline hygiene, not versioned terms. */
export function PipelineDetails({ dealId, info, editable, label: rowLabel }: { dealId: string; info: PipelineInfo; editable: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const [close, setClose] = useState(info.expectedCloseDate?.slice(0, 10) ?? '');
  const [override, setOverride] = useState(info.probabilityPct !== null);
  const [pct, setPct] = useState(info.probabilityPct ?? info.stageDefaultPct);
  const [action, setAction] = useState(info.nextAction ?? '');
  const [due, setDue] = useState(info.nextActionDue?.slice(0, 10) ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const prob = info.probabilityPct ?? info.stageDefaultPct;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={!editable} className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-medium text-label hover:bg-separator disabled:opacity-60">
        <CalendarClock className="size-4 text-label-2" aria-hidden />
        {rowLabel ? <span className="flex-1 text-left">{rowLabel}</span> : null}
        <span className={rowLabel ? 'num text-label-2' : 'num'}>Close {label(info.expectedCloseDate)} · {prob}%</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Pipeline details" subtitle="Used for the forecast and hygiene flags. Changing these doesn’t start a new version.">
        <div className="space-y-5">
          <div>
            <label htmlFor="pd-close" className="mb-1 block px-1 text-footnote font-medium text-label-2">Expected close</label>
            <input id="pd-close" type="date" value={close} onChange={(e) => setClose(e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-1">
              <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="size-5 accent-[var(--accent)]" />
              <span>
                <span className="block text-body">Set probability for this deal</span>
                <span className="block text-footnote text-label-2">Otherwise the stage default ({info.stageDefaultPct}%) applies.</span>
              </span>
            </label>
            {override ? (
              <div className="flex items-center gap-3 px-1">
                <input aria-label="Probability" type="range" min={0} max={100} step={5} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="flex-1 accent-[var(--accent)]" />
                <span className="num w-12 text-right text-headline">{pct}%</span>
              </div>
            ) : null}
          </div>
          <div>
            <label htmlFor="pd-action" className="mb-1 block px-1 text-footnote font-medium text-label-2">Next action</label>
            <input id="pd-action" value={action} maxLength={200} onChange={(e) => setAction(e.target.value)} placeholder="e.g. Send revised proposal" className={inputCls} />
          </div>
          <div>
            <label htmlFor="pd-due" className="mb-1 block px-1 text-footnote font-medium text-label-2">Due</label>
            <input id="pd-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} />
          </div>
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await updatePipelineDetails(dealId, { expectedCloseDate: close || null, probabilityPct: override ? pct : null, nextAction: action.trim() || null, nextActionDue: due || null });
                  if (!r.ok) return setError(r.error);
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              Save
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
