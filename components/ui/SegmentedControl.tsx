'use client';

import { motion } from 'framer-motion';
import { useId, useRef, type KeyboardEvent } from 'react';
import { cn } from './cn';

export interface Segment<T extends string> {
  value: T;
  label: string;
  /** Cards only: a line under the label. */
  description?: string;
}

/** Apple-style segmented control (Sale / Rental, 12 / 24 / 36). Arrow keys move the selection. */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  label,
  className,
  variant = 'segmented',
  disabled,
}: {
  segments: Segment<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  /** "cards": large selectable cards with an optional description (still one radio group). */
  variant?: 'segmented' | 'cards';
  disabled?: boolean;
}) {
  const layoutId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    if (!fwd && e.key !== 'ArrowLeft' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const next = (i + (fwd ? 1 : -1) + segments.length) % segments.length;
    onChange(segments[next]!.value);
    refs.current[next]?.focus();
  };
  if (variant === 'cards') {
    return (
      <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={cn('grid auto-cols-fr grid-flow-col gap-2', className)}>
        {segments.map((s, i) => {
          const active = s.value === value;
          return (
            <button
              key={s.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(s.value)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn(
                'flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-[var(--radius-control)] border-2 px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                active ? 'border-accent bg-accent-soft' : 'border-separator bg-surface hover:border-separator-strong',
              )}
            >
              <span className="flex items-center gap-1.5 text-subhead font-semibold text-label">
                <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-full border-2', active ? 'border-accent' : 'border-separator-strong')} aria-hidden>
                  {active ? <span className="size-2 rounded-full bg-accent" /> : null}
                </span>
                {s.label}
              </span>
              {s.description ? <span className="pl-5.5 text-caption text-label-2">{s.description}</span> : null}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-grid auto-cols-fr grid-flow-col rounded-[9px] bg-surface-2 p-0.5', className)}>
      {segments.map((s, i) => {
        const active = s.value === value;
        return (
          <button
            key={s.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(s.value)}
            onKeyDown={(e) => onKey(e, i)}
            className="relative min-h-11 min-w-16 rounded-[7px] px-3 text-subhead font-medium text-label disabled:cursor-not-allowed disabled:opacity-60"
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 rounded-[7px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)] dark:bg-[#636366]"
                transition={{ type: 'spring', stiffness: 500, damping: 40 }}
              />
            ) : null}
            <span className="relative">{s.label}</span>
          </button>
        );
      })}
    </div>
  );
}
