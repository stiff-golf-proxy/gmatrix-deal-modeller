'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from './cn';

/**
 * A grouped-list row that expands in place (progressive disclosure, brief §12.1). The summary on
 * the right says what's inside, so a collapsed row still tells you the current value.
 */
export function Disclosure({ label, summary, children, defaultOpen = false, badge }: { label: string; summary?: ReactNode; children: ReactNode; defaultOpen?: boolean; badge?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left">
        <span className="flex-1 text-body">
          {label} {badge}
        </span>
        {summary ? <span className="num truncate text-right text-subhead text-label-2">{summary}</span> : null}
        <ChevronRight className={cn('size-4 shrink-0 text-label-3 transition-transform duration-200', open && 'rotate-90')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={id}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduce ? undefined : { height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 45 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-1">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
