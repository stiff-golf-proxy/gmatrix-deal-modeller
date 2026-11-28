'use client';

import { CheckCircle2, Clock, Send, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { decideApproval, submitForApproval, withdrawApproval } from '@/app/actions/approvals';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { formatRand } from '@/lib/format';

export interface ApprovalInfo {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  version: number;
  reasons: { rule: string; message: string; actual: number; limit: number }[];
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  comment: string | null;
}

const when = (iso: string) => new Date(iso).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function reasonText(r: ApprovalInfo['reasons'][number]) {
  if (r.rule === 'PEAK_CASH') return `Peak cash ${formatRand(r.actual)} is over the ${formatRand(r.limit)} limit.`;
  if (r.rule === 'TCV_THRESHOLD') return `Contract value ${formatRand(r.actual)} is over the ${formatRand(r.limit)} threshold.`;
  return r.message;
}

export function ApprovalPanel({ dealId, stage, version, latest, canSubmit, canDecide, canWithdraw }: { dealId: string; stage: string; version: number; latest: ApprovalInfo | null; canSubmit: boolean; canDecide: boolean; canWithdraw: boolean }) {
  const [pending, start] = useTransition();
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      if (r.ok) {
        setComment('');
        router.refresh();
      }
    });

  const current = latest && latest.version === version ? latest : null;
  const feedback = msg ? msg.ok ? <FormNotice>{msg.text}</FormNotice> : <FormError>{msg.text}</FormError> : null;

  if (stage === 'AWAITING_APPROVAL' && current?.status === 'PENDING') {
    return (
      <section aria-label="Approval" className="mb-6 space-y-3 rounded-[var(--radius-card)] bg-caution-soft p-4">
        <div className="flex items-start gap-2">
          <Clock className="mt-0.5 size-5 shrink-0 text-caution" aria-hidden />
          <div className="min-w-0">
            <h2 className="text-headline font-semibold">Waiting for Management approval</h2>
            <p className="text-footnote text-label-2">
              Version {current.version} · requested by {current.requestedBy} · {when(current.requestedAt)}
            </p>
          </div>
        </div>
        <ul className="ml-7 list-disc space-y-0.5 text-subhead">
          {current.reasons.map((r) => (
            <li key={r.rule}>{reasonText(r)}</li>
          ))}
        </ul>
        {current.comment ? <p className="ml-7 text-subhead text-label-2">“{current.comment}”</p> : null}
        {canDecide ? (
          <div className="ml-7 space-y-2">
            <label htmlFor="decision-comment" className="block text-footnote font-medium text-label-2">
              Comment (needed to send it back)
            </label>
            <textarea id="decision-comment" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} className="w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 py-2 text-body" />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => run(() => decideApproval(current.id, { decision: 'APPROVED', comment }))} loading={pending}>
                <CheckCircle2 className="size-4" aria-hidden /> Approve
              </Button>
              <Button variant="destructive" onClick={() => run(() => decideApproval(current.id, { decision: 'REJECTED', comment }))} disabled={pending}>
                <XCircle className="size-4" aria-hidden /> Send back
              </Button>
            </div>
          </div>
        ) : canWithdraw ? (
          <div className="ml-7">
            <Button variant="plain" onClick={() => run(() => withdrawApproval(dealId))} disabled={pending}>
              Withdraw request
            </Button>
          </div>
        ) : null}
        <div className="ml-7">{feedback}</div>
      </section>
    );
  }

  if (stage === 'APPROVED' && current?.status === 'APPROVED') {
    return (
      <section aria-label="Approval" className="mb-6 flex flex-wrap items-start gap-2 rounded-[var(--radius-card)] bg-positive-soft p-4">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-positive" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-headline font-semibold">{current.decidedBy ? `Approved by ${current.decidedBy}` : 'Approved — within all limits'}</h2>
          <p className="text-footnote text-label-2">
            Version {current.version} · {current.decidedAt ? when(current.decidedAt) : ''}
            {current.comment && current.decidedBy ? ` · “${current.comment}”` : ''}. Ready to convert to an agreement. Changing the deal starts a new version that must be submitted again.
          </p>
        </div>
      </section>
    );
  }

  const rejected = latest?.status === 'REJECTED' ? latest : null;
  return (
    <section aria-label="Approval" className="mb-6 space-y-3">
      {rejected ? (
        <div className="flex items-start gap-2 rounded-[var(--radius-card)] bg-negative-soft p-4">
          <XCircle className="mt-0.5 size-5 shrink-0 text-negative" aria-hidden />
          <div>
            <h2 className="text-headline font-semibold">Sent back by {rejected.decidedBy}</h2>
            <p className="text-subhead">“{rejected.comment}”</p>
            <p className="text-footnote text-label-2">Version {rejected.version} · {rejected.decidedAt ? when(rejected.decidedAt) : ''}. Change the deal and submit again.</p>
          </div>
        </div>
      ) : null}
      {canSubmit ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => run(() => submitForApproval(dealId))} loading={pending}>
            <Send className="size-4" aria-hidden /> Submit for approval
          </Button>
          <span className="text-footnote text-label-2">Submits the ★ scenario. If it’s within every limit it’s approved straight away.</span>
        </div>
      ) : null}
      {feedback}
    </section>
  );
}
