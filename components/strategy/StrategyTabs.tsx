'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/components/ui/cn';

/** Strategy is split into the local (regional) business, international markets, and the group itself. */
const GROUPS = [
  { label: 'Regional', tabs: [{ href: '/strategy/regional', label: 'Pillars' }] },
  {
    label: 'International',
    tabs: [
      { href: '/strategy/markets', label: 'Markets' },
      { href: '/strategy/network', label: 'Network' },
    ],
  },
  {
    label: 'Group',
    tabs: [
      { href: '/strategy', label: 'Ownership' },
      { href: '/strategy/exclusivity', label: 'Exclusivity' },
    ],
  },
];

export function StrategyTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Strategy" className="flex max-w-full flex-wrap items-end gap-x-4 gap-y-2 overflow-x-auto">
      {GROUPS.map((g) => (
        <div key={g.label} role="group" aria-label={g.label}>
          <div className="mb-1 px-1 text-caption font-semibold uppercase tracking-wide text-label-2">{g.label}</div>
          <div className="inline-flex rounded-[var(--radius-control)] bg-surface-2 p-0.5">
            {g.tabs.map((t) => {
              const active = pathname === t.href || (t.href !== '/strategy' && pathname.startsWith(`${t.href}/`));
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn('flex min-h-9 items-center whitespace-nowrap rounded-[calc(var(--radius-control)-2px)] px-4 text-subhead font-medium', active ? 'bg-surface text-label shadow-sm' : 'text-label-2 hover:text-label')}
                >
                  {t.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
