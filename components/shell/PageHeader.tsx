import type { ReactNode } from 'react';

/** Large-title header with a translucent sticky bar (brief §12.1 Depth). */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="glass sticky top-0 z-30 -mx-4 mb-6 border-b border-separator px-4 pb-4 pt-6 md:-mx-8 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-large-title font-bold">{title}</h1>
          {subtitle ? <p className="mt-1 text-subhead text-label-2">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
