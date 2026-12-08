'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/components/ui/cn';

const TABS = [
  { href: '/strategy/network', label: 'Network' },
  { href: '/strategy/markets', label: 'Markets' },
  { href: '/strategy', label: 'Ownership' },
  { href: '/strategy/exclusivity', label: 'Exclusivity' },
];

export function StrategyTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Strategy" className="inline-flex max-w-full overflow-x-auto rounded-[var(--radius-control)] bg-surface-2 p-0.5">
      {TABS.map((t) => {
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
    </nav>
  );
}
