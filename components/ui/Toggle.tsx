'use client';

import { useId, useState } from 'react';
import { cn } from './cn';

/** iOS-style switch backed by a real checkbox (submits "on" when checked). */
export function Toggle({ name, label, defaultChecked, disabled, description }: { name: string; label: string; defaultChecked?: boolean; disabled?: boolean; description?: string }) {
  const id = useId();
  const [on, setOn] = useState(!!defaultChecked);
  return (
    <label htmlFor={id} className={cn('flex min-h-11 cursor-pointer items-center justify-between gap-4', disabled && 'cursor-default opacity-60')}>
      <span>
        <span className="block text-body">{label}</span>
        {description ? <span className="block text-footnote text-label-2">{description}</span> : null}
      </span>
      <span className="relative inline-flex shrink-0">
        <input id={id} type="checkbox" name={name} role="switch" checked={on} disabled={disabled} onChange={(e) => setOn(e.target.checked)} className="peer sr-only" />
        <span className={cn('h-[31px] w-[51px] rounded-full transition-colors duration-200 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]', on ? 'bg-positive' : 'bg-separator-strong')} />
        <span className={cn('absolute left-[2px] top-[2px] size-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15),0_1px_1px_rgb(0_0_0/0.16)] transition-transform duration-200 ease-[var(--ease-spring)]', on && 'translate-x-5')} />
      </span>
    </label>
  );
}
