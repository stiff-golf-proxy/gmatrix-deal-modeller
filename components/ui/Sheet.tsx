'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A sheet that slides in from the right (bottom on phones) over a blurred backdrop — editing
 * happens in sheets, not full-page navigations (brief §12.3). Esc and the backdrop close it;
 * focus moves into the sheet and returns to the opener afterwards.
 */
const noopSubscribe = () => () => {};

export function Sheet({ open, onClose, title, subtitle, children, footer }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const reduce = useReducedMotion();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => panel.current?.querySelector<HTMLElement>('input:not([type=hidden]),select,textarea,button')?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')];
        if (!f.length) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener.current?.focus?.();
    };
  }, [open, onClose]);

  // Portals need the document; render nothing on the server and during hydration, then mount.
  if (!mounted) return null;
  const spring = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 420, damping: 40 };
  // Slide from the right on tablet/desktop, from the bottom on phones.
  const wide = window.matchMedia('(min-width: 640px)').matches;
  const hidden = reduce ? { opacity: 0 } : wide ? { x: '100%' } : { y: '100%' };
  const shown = reduce ? { opacity: 1 } : wide ? { x: 0 } : { y: 0 };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-black/25 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }} onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-[var(--radius-sheet)] bg-bg shadow-sheet sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[480px] sm:rounded-none sm:rounded-l-[var(--radius-sheet)]"
            initial={hidden}
            animate={shown}
            exit={hidden}
            transition={spring}
          >
            <header className="glass flex items-start justify-between gap-3 border-b border-separator px-5 py-4 sm:rounded-tl-[var(--radius-sheet)]">
              <div className="min-w-0">
                <h2 id={titleId} className="text-title-3 font-semibold">
                  {title}
                </h2>
                {subtitle ? <p className="mt-0.5 text-footnote text-label-2">{subtitle}</p> : null}
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
                <X className="size-5" aria-hidden />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
            {footer ? <footer className="glass border-t border-separator px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</footer> : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
