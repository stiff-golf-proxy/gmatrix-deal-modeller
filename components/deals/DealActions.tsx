'use client';

import { Copy, History, ArrowRightLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { cloneDeal, updateDealStage } from '@/app/actions/deals';
import { FormError } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { Toggle } from '@/components/ui/Toggle';
import { formatRand } from '@/lib/format';

const selectCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';

const MANUAL_STAGES = [
  ['LEAD', 'Lead'],
  ['QUALIFIED', 'Qualified'],
  ['MODELLING', 'Modelling'],
  ['PROPOSED', 'Proposed'],
  ['NEGOTIATION', 'Negotiation'],
  ['LOST', 'Lost'],
] as const;

const LOST_REASONS = [
  ['PRICE', 'Price'],
  ['COMPETITOR', 'Competitor'],
  ['NO_BUDGET', 'No budget'],
  ['TIMING', 'Timing'],
  ['OTHER', 'Other'],
] as const;

export interface VersionRow {
  id: string;
  version: number;
  stageLabel: string;
  issuedAt: string | null;
  changedAt: string;
  scenarioName: string;
  mrr: number;
  tcv: number;
}

const date = (iso: string) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

/** Stage picker. Lost needs a reason; approval and DraftSmith stages come from their own workflows. */
/** `label`: show as a labelled row (e.g. in the More menu) — "Stage … Modelling". */
export function StageControl({ dealId, stage, stageLabel, label }: { dealId: string; stage: string; stageLabel: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState(stage);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const manual = MANUAL_STAGES.some(([v]) => v === stage);
  const save = () =>
    start(async () => {
      const r = await updateDealStage(dealId, { stage: next as (typeof MANUAL_STAGES)[number][0], lostReason: next === 'LOST' ? (reason as (typeof LOST_REASONS)[number][0]) || undefined : undefined, lostReasonNote: note || undefined });
      if (!r.ok) return setError(r.error);
      setOpen(false);
      router.refresh();
    });
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} aria-label={`Stage: ${stageLabel}. Change stage`}>
        {label ? (
          <>
            <ArrowRightLeft className="size-4 text-label-2" aria-hidden />
            <span className="flex-1 text-left">{label}</span>
            <span className="text-label-2">{stageLabel}</span>
          </>
        ) : (
          stageLabel
        )}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Change stage" subtitle={manual ? 'Moving to Proposed or later marks this version as issued.' : 'This stage is set by the approval or DraftSmith workflow.'}>
        <div className="space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="stage" className="block px-1 text-footnote font-medium text-label-2">
              Stage
            </label>
            <select id="stage" className={selectCls} value={next} onChange={(e) => setNext(e.target.value)}>
              {!manual ? <option value={stage}>{stageLabel}</option> : null}
              {MANUAL_STAGES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {next === 'LOST' ? (
            <>
              <div className="space-y-1.5">
                <label htmlFor="lost" className="block px-1 text-footnote font-medium text-label-2">
                  Why was it lost?
                </label>
                <select id="lost" className={selectCls} value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="" disabled>
                    Choose a reason
                  </option>
                  {LOST_REASONS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            </>
          ) : null}
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} loading={pending} disabled={next === stage || (next === 'LOST' && !reason)}>
              Save
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

export function VersionHistory({ currentVersion, currentId, viewingId, versions, label }: { currentVersion: number; currentId: string; viewingId: string; versions: VersionRow[]; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="plain" onClick={() => setOpen(true)}>
        <History className={label ? 'size-4 text-label-2' : 'size-4'} aria-hidden />
        {label ? (
          <>
            <span className="flex-1 text-left">{label}</span>
            <span className="text-label-2">Version {currentVersion}</span>
          </>
        ) : (
          <> Version {currentVersion}</>
        )}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Versions" subtitle="Each time a proposed deal is edited, the previous version is kept as it was.">
        <ul className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
          <li>
            <Link href={`/deals/${currentId}`} onClick={() => setOpen(false)} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-2">
              <span>
                <span className="block text-body font-medium">Version {currentVersion}</span>
                <span className="block text-footnote text-label-2">Current — editable</span>
              </span>
              {viewingId === currentId ? <Badge tone="positive">Viewing</Badge> : null}
            </Link>
          </li>
          {versions.map((v) => (
            <li key={v.id}>
              <Link href={`/deals/${v.id}`} onClick={() => setOpen(false)} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-2">
                <span className="min-w-0">
                  <span className="block text-body font-medium">Version {v.version}</span>
                  <span className="block truncate text-footnote text-label-2">
                    {v.issuedAt ? `Issued ${date(v.issuedAt)}` : `Saved ${date(v.changedAt)}`} · {v.stageLabel} · {v.scenarioName}
                  </span>
                </span>
                <span className="num shrink-0 text-right text-subhead">
                  {formatRand(v.mrr)}
                  <span className="block text-caption text-label-2">/ month · TCV {formatRand(v.tcv)}</span>
                </span>
                {viewingId === v.id ? <Badge tone="positive">Viewing</Badge> : null}
              </Link>
            </li>
          ))}
          {versions.length === 0 ? <li className="px-4 py-3 text-subhead text-label-2">No earlier versions yet.</li> : null}
        </ul>
      </Sheet>
    </>
  );
}

export function CloneButton({ dealId, title, customerId, customers }: { dealId: string; title: string; customerId: string | null; customers: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [cust, setCust] = useState(customerId ?? '');
  const [name, setName] = useState(`${title} (copy)`.slice(0, 120));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = (form: FormData) =>
    start(async () => {
      const r = await cloneDeal(dealId, { customerId: cust, title: name, refreshCosts: form.get('refreshCosts') === 'on' });
      if (!r.ok) return setError(r.error);
      router.push(`/deals/${r.data!.id}`);
    });
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Copy className="size-4" aria-hidden /> Clone
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Clone deal" subtitle="Creates a new draft with every scenario copied. This deal isn’t changed.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
          className="space-y-5"
        >
          <div className="space-y-1.5">
            <label htmlFor="clone-customer" className="block px-1 text-footnote font-medium text-label-2">
              Customer
            </label>
            <select id="clone-customer" className={selectCls} value={cust} onChange={(e) => setCust(e.target.value)}>
              <option value="" disabled>
                Choose a customer
              </option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.id === customerId ? ' (same customer)' : ''}
                </option>
              ))}
            </select>
          </div>
          <TextField label="Title" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="rounded-[var(--radius-card)] bg-surface px-4 py-1 shadow-card">
            <Toggle name="refreshCosts" label="Refresh costs from the catalogue" description="Use today’s device costs. Prices and fees stay as they are." defaultChecked />
          </div>
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={!cust || name.trim().length < 2}>
              Clone deal
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
