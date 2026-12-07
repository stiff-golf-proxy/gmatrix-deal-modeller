'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, Sparkles } from 'lucide-react';
import { openAdvisor } from '../advisor/events';
import { cn } from '../ui/cn';
import { NAV } from './nav';
import { ThemeToggle } from './ThemeToggle';

const isActive = (pathname: string, href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));

export function Sidebar({ user, signOutAction, allowed, badges = {} }: { user: { name: string; roleLabel: string }; signOutAction: () => Promise<void>; allowed: string[]; badges?: Record<string, number> }) {
  const pathname = usePathname();
  return (
    <aside className="glass sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-separator md:flex">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <Logo />
        <span className="text-headline font-semibold">G Matrix</span>
      </div>
      <nav aria-label="Main" className="flex-1 space-y-0.5 px-3 py-2">
        {NAV.filter((n) => allowed.includes(n.href)).map(({ href, section, label, icon: Icon }) => {
          const active = isActive(pathname, section ?? href);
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
              <span className="flex-1">{label}</span>
              {badges[href] ? (
                <span className="num min-w-6 rounded-full bg-caution px-1.5 text-center text-caption font-semibold text-white dark:text-black" aria-label={`${badges[href]} waiting`}>
                  {badges[href]}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="px-3 pb-3">
        <button type="button" onClick={() => openAdvisor()} className="flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-control)] bg-accent-soft px-3 text-subhead font-semibold text-accent hover:bg-accent/15">
          <Sparkles className="size-[18px]" strokeWidth={1.75} aria-hidden />
          <span className="flex-1 text-left">Advisor</span>
          <kbd className="rounded-[5px] border border-accent/30 px-1.5 font-sans text-caption font-medium" aria-label="Keyboard shortcut Command K">⌘K</kbd>
        </button>
      </div>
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
      <button type="button" onClick={() => openAdvisor()} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-accent">
        <Sparkles className="size-6" strokeWidth={1.6} aria-hidden />
        Advisor
      </button>
    </nav>
  );
}

export function Logo({ className }: { className?: string }) {
  // The G Matrix mark (transparent PNG, 633×436). Decorative next to the "G Matrix" wordmark.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/gmatrix-mark.png" alt="" width={633} height={436} className={cn('h-7 w-auto', className)} />;
}
