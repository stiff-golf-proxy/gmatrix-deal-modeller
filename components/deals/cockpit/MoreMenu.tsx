'use client';

import { ChevronDown, MoreHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

/**
 * The deal's secondary actions behind one "More" button. The panel stays mounted while closed, so an
 * action that opens a sheet (stage, owner, clone…) keeps its sheet open after the panel closes —
 * sheets render in a portal outside it. Clicking an item, Esc or a click outside closes the panel.
 */
export function MoreMenu({ children, label = 'More' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-semibold text-label hover:bg-separator"
      >
        <MoreHorizontal className="size-4" aria-hidden /> {label}
        <ChevronDown className={cn('size-4 text-label-2 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <div
        id={id}
        hidden={!open}
        // Close once an item has been used (after its own click handler ran).
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a,button')) setTimeout(() => setOpen(false), 0);
        }}
        className={cn(
          'absolute right-0 top-12 z-40 w-72 overflow-hidden rounded-[var(--radius-card)] bg-surface py-1 shadow-sheet',
          // Every item reads as a plain row, whatever button style it brings.
          '[&_a]:flex [&_a]:min-h-11 [&_a]:w-full [&_a]:items-center [&_a]:justify-start [&_a]:gap-2 [&_a]:rounded-none [&_a]:bg-transparent [&_a]:px-4 [&_a]:text-body [&_a]:font-normal [&_a]:text-label [&_a]:shadow-none [&_a:hover]:bg-surface-2',
          '[&_button]:flex [&_button]:min-h-11 [&_button]:w-full [&_button]:items-center [&_button]:justify-start [&_button]:gap-2 [&_button]:rounded-none [&_button]:bg-transparent [&_button]:px-4 [&_button]:text-body [&_button]:font-normal [&_button]:text-label [&_button]:shadow-none [&_button:hover]:bg-surface-2',
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** A labelled group of items in the More menu. */
export function MoreGroup({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="border-b border-separator py-1 last:border-b-0">
      {label ? <div className="px-4 pb-1 pt-2 text-caption font-semibold uppercase tracking-wide text-label-3">{label}</div> : null}
      {children}
    </div>
  );
}
