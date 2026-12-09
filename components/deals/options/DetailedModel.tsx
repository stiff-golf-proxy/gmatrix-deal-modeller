'use client';

import { ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

/** Folds the full scenario cockpit away under the options model; it stays one click away. */
export function DetailedModel({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-6">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-card)] bg-surface px-4 py-3 text-left shadow-card hover:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block text-headline font-semibold">Detailed scenario model</span>
          <span className="block text-footnote text-label-2">Line items, funder, installation, escalation and approval checks: the figures behind the proposal and agreement.</span>
        </span>
        <ChevronRight className={cn('size-5 shrink-0 text-label-3 transition-transform', open && 'rotate-90')} aria-hidden />
      </button>
      {open ? <div className="mt-4">{children}</div> : null}
    </div>
  );
}
