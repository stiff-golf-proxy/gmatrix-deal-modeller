import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../ui/cn';

/**
 * Large-title header with a translucent sticky bar that always spans the full content width
 * (brief §12.1 Depth). `width` constrains the header's contents to match the page below it.
 */
export function PageHeader({ title, subtitle, actions, back, width }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: { href: string; label: string }; width?: string }) {
  return (
    <header className="glass sticky top-0 z-30 -mx-4 mb-6 border-b border-separator px-4 pb-4 pt-6 md:-mx-8 md:px-8">
      <div className={cn('mx-auto', width)}>
        {back ? (
          <Link href={back.href} className="-ml-1 -mt-3 mb-1 inline-flex min-h-11 items-center text-subhead text-accent">
            <ChevronLeft className="size-5" aria-hidden /> {back.label}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-large-title font-bold [text-wrap:balance]">{title}</h1>
            {subtitle ? <div className="mt-1 text-subhead text-label-2">{subtitle}</div> : null}
          </div>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      </div>
    </header>
  );
}
