'use client';

import { Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Quantity stepper: − / + buttons (44 pt) around an editable whole number. */
export function Stepper({ value, onChange, label, min = 0, max = 1_000_000, step = 1, disabled }: { value: number; onChange: (n: number) => void; label: string; min?: number; max?: number; step?: number; disabled?: boolean }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n))));
  return (
    <div className="inline-flex items-center rounded-[var(--radius-control)] bg-surface-2" role="group" aria-label={label}>
      <button type="button" disabled={disabled || value <= min} onClick={() => set(value - step)} aria-label={`Decrease ${label}`} className="flex size-11 items-center justify-center text-accent disabled:text-label-3">
        <Minus className="size-4" aria-hidden />
      </button>
      <input
        aria-label={label}
        inputMode="numeric"
        disabled={disabled}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(/\s/g, ''));
          if (e.target.value.trim() !== '' && Number.isInteger(n) && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setText(String(value))}
        className="num w-16 bg-transparent text-center text-body font-medium text-label focus:outline-none"
      />
      <button type="button" disabled={disabled || value >= max} onClick={() => set(value + step)} aria-label={`Increase ${label}`} className="flex size-11 items-center justify-center text-accent disabled:text-label-3">
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
