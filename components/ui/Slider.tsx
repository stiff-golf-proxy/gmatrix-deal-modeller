'use client';

import { RotateCcw } from 'lucide-react';
import { useId } from 'react';
import { cn } from './cn';

/**
 * A labelled range slider with its value spelled out, for live what-if controls. Arrow keys move
 * one step; the reset button appears once it has moved from `neutral`.
 */
export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  display,
  detail,
  neutral,
  className,
  hideLabel,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  /** The value as words, e.g. "R1,510 (+5%)". */
  display: string;
  detail?: string;
  /** The "as modelled" value; when set and different, shows a reset button. */
  neutral?: number;
  className?: string;
  /** Keep the label for screen readers only (the caller shows the value elsewhere). */
  hideLabel?: boolean;
}) {
  const id = useId();
  const moved = neutral !== undefined && value !== neutral;
  const pct = ((value - min) / (max - min)) * 100;
  const neutralPct = neutral !== undefined ? ((neutral - min) / (max - min)) * 100 : null;
  return (
    <div className={cn('space-y-1', className)}>
      <div className={cn('flex items-baseline justify-between gap-2', hideLabel && 'sr-only')}>
        <label htmlFor={id} className="text-footnote font-medium text-label-2">
          {label}
        </label>
        <span className="flex items-center gap-1">
          <output htmlFor={id} className={cn('num text-subhead font-semibold', moved ? 'text-accent' : 'text-label')}>
            {display}
          </output>
          {moved ? (
            <button type="button" onClick={() => onChange(neutral!)} aria-label={`Reset ${label}`} className="flex size-7 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
              <RotateCcw className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </span>
      </div>
      <div className="relative flex h-7 items-center">
        <div className="absolute inset-x-0 h-1.5 rounded-full bg-surface-2" aria-hidden />
        {neutralPct !== null ? (
          <div
            className="absolute h-1.5 rounded-full bg-accent"
            style={{ left: `${Math.min(neutralPct, pct)}%`, width: `${Math.abs(pct - neutralPct)}%` }}
            aria-hidden
          />
        ) : (
          <div className="absolute left-0 h-1.5 rounded-full bg-accent" style={{ width: `${pct}%` }} aria-hidden />
        )}
        {neutralPct !== null ? <div className="absolute h-3 w-0.5 -translate-x-1/2 rounded bg-label-3" style={{ left: `${neutralPct}%` }} aria-hidden /> : null}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-valuetext={display}
          className="relative z-10 h-7 w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-[0_1px_4px_rgb(0_0_0/0.35)] [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_1px_4px_rgb(0_0_0/0.35)] focus-visible:outline-none focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-accent-soft"
        />
      </div>
      {detail ? <p className="text-caption text-label-2">{detail}</p> : null}
    </div>
  );
}
