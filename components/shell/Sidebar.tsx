'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { cn } from '../ui/cn';
import { NAV } from './nav';
import { ThemeToggle } from './ThemeToggle';

const isActive = (pathname: string, href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));

export function Sidebar({ user, signOutAction }: { user: { name: string; roleLabel: string }; signOutAction: () => Promise<void> }) {
  const pathname = usePathname();
  return (
    <aside className="glass sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-separator md:flex">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <Logo />
        <span className="text-headline font-semibold">G Matrix</span>
      </div>
      <nav aria-label="Main" className="flex-1 space-y-0.5 px-3 py-2">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-3 text-subhead font-medium transition-colors',
                active ? 'bg-accent-soft text-accent' : 'text-label hover:bg-surface-2',
              )}
            >
              <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-3 border-t border-separator p-4">
        <ThemeToggle />
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-subhead font-medium">{user.name}</div>
            <div className="text-footnote text-label-2">{user.roleLabel}</div>
          </div>
          <form action={signOutAction}>
            <button type="submit" aria-label="Sign out" title="Sign out" className="flex size-11 items-center justify-center rounded-[var(--radius-control)] text-label-2 hover:bg-surface-2">
              <LogOut className="size-[18px]" strokeWidth={1.75} aria-hidden />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

export function TabBar() {
  const pathname = usePathname();
  // Narrow screens: the five most-used destinations; the rest live under Settings / Overview.
  const items = NAV.filter((n) => ['/', '/pipeline', '/deals', '/resellers', '/settings'].includes(n.href));
  return (
    <nav aria-label="Main" className="glass fixed inset-x-0 bottom-0 z-40 flex border-t border-separator pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium', active ? 'text-accent' : 'text-label-2')}>
            <Icon className="size-6" strokeWidth={1.6} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={cn('size-7', className)} aria-hidden>
      <rect width="28" height="28" rx="7" fill="var(--accent)" />
      <path d="M19.5 10.2A6.5 6.5 0 1 0 20.5 14h-6" fill="none" stroke="var(--accent-text)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
