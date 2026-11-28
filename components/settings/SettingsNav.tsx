'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { cn } from '../ui/cn';
import { SETTINGS_SECTIONS } from './sections';

/** macOS System Settings–style category list (brief §3.1). */
export function SettingsNav({ visible, className }: { visible: string[]; className?: string }) {
  const pathname = usePathname();
  const sections = SETTINGS_SECTIONS.filter((s) => visible.includes(s.slug));
  return (
    <nav aria-label="Settings" className={cn('space-y-0.5', className)}>
      {sections.map(({ slug, label, icon: Icon }) => {
        const href = `/settings/${slug}`;
        const active = pathname === href;
        return (
          <Link
            key={slug}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn('flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-2.5 text-subhead', active ? 'bg-accent text-accent-text' : 'hover:bg-surface-2')}
          >
            <span className={cn('flex size-7 items-center justify-center rounded-[7px]', active ? 'bg-white/20' : 'bg-surface-2 text-label-2')}>
              <Icon className="size-4" strokeWidth={1.75} aria-hidden />
            </span>
            <span className="flex-1">{label}</span>
            <ChevronRight className="size-4 opacity-40 md:hidden" aria-hidden />
          </Link>
        );
      })}
    </nav>
  );
}
