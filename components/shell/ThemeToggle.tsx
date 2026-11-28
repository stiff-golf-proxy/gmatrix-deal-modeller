'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../ui/cn';

type Pref = 'light' | 'dark' | 'system';

function apply(pref: Pref) {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themePref = pref;
}

/** Follows the system by default, with a manual override (brief §12.2). */
export function ThemeToggle({ className }: { className?: string }) {
  const [pref, setPref] = useState<Pref>('system');

  useEffect(() => {
    try {
      setPref((localStorage.getItem('gm-theme') as Pref) || 'system');
    } catch {}
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if ((document.documentElement.dataset.themePref ?? 'system') === 'system') apply('system');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const choose = (p: Pref) => {
    setPref(p);
    try {
      localStorage.setItem('gm-theme', p);
    } catch {}
    apply(p);
  };

  const opts: { v: Pref; icon: typeof Sun; label: string }[] = [
    { v: 'light', icon: Sun, label: 'Light' },
    { v: 'dark', icon: Moon, label: 'Dark' },
    { v: 'system', icon: Monitor, label: 'Match system' },
  ];
  return (
    <div role="radiogroup" aria-label="Appearance" className={cn('inline-flex rounded-[9px] bg-surface-2 p-0.5', className)}>
      {opts.map(({ v, icon: Icon, label }) => (
        <button
          key={v}
          role="radio"
          aria-checked={pref === v}
          aria-label={label}
          title={label}
          onClick={() => choose(v)}
          className={cn('flex size-11 items-center justify-center rounded-[7px] text-label-2 transition-colors', pref === v && 'bg-surface text-label shadow-[0_1px_3px_rgb(0_0_0/0.12)]')}
        >
          <Icon className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      ))}
    </div>
  );
}
