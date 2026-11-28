import type { ReactNode } from 'react';
import { cn } from './cn';

/** Inset grouped list, Settings-style: labels left, values right-aligned (brief §12.3). */
export function Group({ header, footer, children, className }: { header?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('space-y-1.5', className)}>
      {header ? <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">{header}</h2> : null}
      <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">{children}</div>
      {footer ? <p className="px-4 text-footnote text-label-2">{footer}</p> : null}
    </section>
  );
}

export function Row({ label, value, children, className }: { label: ReactNode; value?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-11 items-center justify-between gap-4 px-4 py-2.5 text-body', className)}>
      <span className="text-label">{label}</span>
      <span className="num min-w-0 text-right text-label-2">{value ?? children}</span>
    </div>
  );
}
