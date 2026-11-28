'use client';

import { ArrowRight, CheckCircle2, ExternalLink, RotateCcw, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { formatPercent } from '@/lib/format';
import type { Card } from '@/lib/advisor/types';

export function AdvisorCard({ card, onUndo, onConfirm, busy }: { card: Card; onUndo: (actionId: string) => void; onConfirm: (actionId: string, decision: 'confirm' | 'cancel') => void; busy: boolean }) {
  const shell = 'rounded-[12px] border border-separator bg-surface p-3 text-subhead';
  if (card.kind === 'change')
    return (
      <div className={cn(shell, card.undone && 'opacity-60')}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <CheckCircle2 className={cn('mt-0.5 size-4 shrink-0', card.undone ? 'text-label-3' : 'text-positive')} aria-hidden />
            <div className="min-w-0">
              <div className="font-medium">{card.undone ? `Undone — ${card.title}` : card.title}</div>
              {card.lines.length ? (
                <ul className="mt-0.5 space-y-0.5 text-footnote text-label-2">
                  {card.lines.map((l, i) => (
                    <li key={i} className={card.undone ? 'line-through' : ''}>
                      {l}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          {card.undoable && !card.undone ? (
            <button type="button" disabled={busy} onClick={() => onUndo(card.actionId)} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-footnote font-semibold text-accent hover:bg-accent-soft disabled:opacity-50">
              <RotateCcw className="size-3.5" aria-hidden /> Undo
            </button>
          ) : null}
        </div>
      </div>
    );
  if (card.kind === 'scenario')
    return (
      <div className={shell}>
        <div className="font-medium">{card.title}</div>
        {card.subtitle ? <div className="text-footnote text-label-2">{card.subtitle}</div> : null}
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
          {card.figures.map((f) => (
            <div key={f.label}>
              <dt className="text-caption text-label-2">{f.label}</dt>
              <dd className="num font-semibold">{f.value}</dd>
            </div>
          ))}
        </dl>
        {card.approval ? (
          <div className={cn('mt-2 flex items-start gap-1.5 rounded-[8px] px-2 py-1.5 text-footnote', card.approval.ok ? 'bg-positive-soft text-positive' : 'bg-caution-soft text-caution')}>
            {card.approval.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden /> : <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
            <span className="font-medium">{card.approval.ok ? 'Within approval limits' : `Needs approval: ${card.approval.reasons.join('; ')}`}</span>
          </div>
        ) : null}
      </div>
    );
  if (card.kind === 'compare')
    return (
      <div className={cn(shell, 'overflow-x-auto')}>
        <div className="mb-2 font-medium">{card.title}</div>
        <table className="w-full text-footnote">
          <thead>
            <tr className="text-label-2">
              <th scope="col" className="pb-1 text-left font-normal">
                <span className="sr-only">Measure</span>
              </th>
              {card.columns.map((c) => (
                <th key={c} scope="col" className="pb-1 pl-2 text-right font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {card.rows.map((r) => (
              <tr key={r.label}>
                <th scope="row" className="py-1 text-left font-normal text-label-2">
                  {r.label}
                </th>
                {r.values.map((v, i) => (
                  <td key={i} className="num whitespace-nowrap py-1 pl-2 text-right">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (card.kind === 'coverage')
    return (
      <div className={shell}>
        <div className="font-medium">{card.title}</div>
        <div className="num mt-1 flex items-center gap-2 text-title-3 font-semibold">
          {formatPercent(card.from, 0)} <ArrowRight className="size-4 text-label-2" aria-label="to" /> <span className="text-accent">{formatPercent(card.to, 0)}</span>
        </div>
        <div className="text-footnote text-label-2">Overhead coverage. {card.detail}</div>
      </div>
    );
  if (card.kind === 'confirm')
    return (
      <div className={cn(shell, 'border-accent/40')}>
        <div className="font-medium">{card.title}</div>
        <p className="mt-0.5 text-footnote text-label-2">{card.detail}</p>
        {card.status === 'confirmed' ? (
          <p className="mt-2 text-footnote font-semibold text-positive">Confirmed</p>
        ) : card.status === 'cancelled' ? (
          <p className="mt-2 text-footnote font-semibold text-label-2">Cancelled</p>
        ) : (
          <div className="mt-2 flex gap-2">
            <Button onClick={() => onConfirm(card.actionId, 'confirm')} disabled={busy}>
              {card.confirmLabel}
            </Button>
            <Button variant="secondary" onClick={() => onConfirm(card.actionId, 'cancel')} disabled={busy}>
              Cancel
            </Button>
          </div>
        )}
      </div>
    );
  return (
    <Link href={card.href} className={cn(shell, 'flex items-center justify-between gap-2 hover:bg-surface-2')} {...(card.href.startsWith('/api/') ? { target: '_blank', rel: 'noopener' } : {})}>
      <span>
        <span className="block font-medium text-accent">{card.title}</span>
        {card.detail ? <span className="block text-footnote text-label-2">{card.detail}</span> : null}
      </span>
      <ExternalLink className="size-4 shrink-0 text-label-2" aria-hidden />
    </Link>
  );
}
