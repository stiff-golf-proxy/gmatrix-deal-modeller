'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cn } from './cn';

function parse(text: string): number | null {
  const t = text.replace(/[\s ,]/g, '').replace(/^R/i, '').replace(/%$/, '');
  if (t === '') return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function display(n: number, decimals: number) {
  return n === 0 ? '' : String(Number(n.toFixed(decimals)));
}

/**
 * Numeric input that updates results as you type (direct manipulation, no Calculate button).
 * Keeps its own text so partial input like "1 2" or "12." doesn't fight the user; commits every
 * valid number upward. Out-of-range values show an inline message and aren't committed.
 */
export function NumberField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  min = 0,
  max = 1e12,
  decimals = 2,
  integer,
  hint,
  disabled,
  compact,
  className,
  hideLabel,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  prefix?: string;
  suffix?: string;
  min?: number;
  max?: number;
  decimals?: number;
  integer?: boolean;
  hint?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(display(value, decimals));
  const [error, setError] = useState<string | null>(null);
  const focused = useRef(false);

  // Follow external changes (scenario switch, undo) when not being edited.
  useEffect(() => {
    if (!focused.current) setText(display(value, decimals));
  }, [value, decimals]);

  const commit = (t: string) => {
    const n = parse(t);
    if (n === null) return setError('Enter a number.');
    if (integer && !Number.isInteger(n)) return setError('Use a whole number.');
    if (n < min) return setError(`At least ${min}.`);
    if (n > max) return setError(`At most ${max.toLocaleString('en-ZA')}.`);
    setError(null);
    if (n !== value) onChange(n);
  };

  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className={cn('mb-1 block px-1 text-footnote font-medium text-label-2', hideLabel && 'sr-only')}>
        {label}
      </label>
      <div
        className={cn(
          'flex items-center rounded-[var(--radius-control)] border bg-surface transition-colors focus-within:border-accent focus-within:ring-4 focus-within:ring-accent-soft',
          error ? 'border-negative' : 'border-separator-strong',
          compact ? 'min-h-11' : 'min-h-11',
          disabled && 'opacity-60',
        )}
      >
        {prefix ? <span className="pl-3 text-body text-label-2">{prefix}</span> : null}
        <input
          id={id}
          inputMode={integer ? 'numeric' : 'decimal'}
          value={text}
          disabled={disabled}
          placeholder="0"
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          onFocus={() => (focused.current = true)}
          onBlur={() => {
            focused.current = false;
            const n = parse(text);
            if (n !== null && !error) setText(display(n, decimals));
          }}
          onChange={(e) => {
            setText(e.target.value);
            commit(e.target.value);
          }}
          className="num min-w-0 flex-1 bg-transparent px-3 py-2 text-right text-body text-label placeholder:text-label-3 focus:outline-none"
        />
        {suffix ? <span className="pr-3 text-body text-label-2">{suffix}</span> : null}
      </div>
      {error ? (
        <p id={`${id}-msg`} role="alert" className="mt-1 px-1 text-footnote text-negative">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1 px-1 text-footnote text-label-2">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
