'use client';

import { motion } from 'framer-motion';
import { useId, useRef, type KeyboardEvent } from 'react';
import { cn } from './cn';

export interface Segment<T extends string> {
  value: T;
  label: string;
}

/** Apple-style segmented control (Sale / Rental, 12 / 24 / 36). Arrow keys move the selection. */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  label,
  className,
}: {
  segments: Segment<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const layoutId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + segments.length) % segments.length;
    onChange(segments[next]!.value);
    refs.current[next]?.focus();
  };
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
            onClick={() => onChange(s.value)}
            onKeyDown={(e) => onKey(e, i)}
            className="relative min-h-11 min-w-16 rounded-[7px] px-3 text-subhead font-medium text-label"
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
