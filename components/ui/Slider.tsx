'use client';

import { RotateCcw } from 'lucide-react';
import { useId } from 'react';
import { cn } from './cn';
import { NumberField } from './NumberField';

/** Settings for the number box that replaces the read-out (it accepts values outside the slider's range). */
export interface SliderField {
  prefix?: string;
  suffix?: string;
  integer?: boolean;
  decimals?: number;
  /** Validation for the box; defaults to 0 … 1e12. */
  min?: number;
  max?: number;
  className?: string;
}

/**
 * A labelled range slider with its value spelled out, for live what-if controls. Arrow keys move
 * one step; the reset button appears once it has moved from `neutral`. With `field`, a number box
 * sits beside the label instead of the read-out, so the value can be dragged or typed — typed values
 * may go beyond the slider's range (the thumb then rests at the end).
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
  field,
  disabled,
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
  field?: SliderField;
  disabled?: boolean;
}) {
  const id = useId();
  const moved = neutral !== undefined && value !== neutral;
  const span = max - min || 1;
  const clamp = (v: number) => Math.min(100, Math.max(0, ((v - min) / span) * 100));
  const pct = clamp(value);
  const neutralPct = neutral !== undefined ? clamp(neutral) : null;
  const thumb = Math.min(max, Math.max(min, value));
  return (
    <div className={cn('space-y-1', className)}>
      <div className={cn('flex justify-between gap-2', field ? 'items-center' : 'items-baseline', hideLabel && 'sr-only')}>
        <label htmlFor={id} className="text-footnote font-medium text-label-2">
          {label}
        </label>
        <span className="flex items-center gap-1">
          {field ? (
            <NumberField
              label={`${label} (exact value)`}
              hideLabel
              value={value}
              onChange={onChange}
              prefix={field.prefix}
              suffix={field.suffix}
              integer={field.integer}
              decimals={field.decimals}
              min={field.min}
              max={field.max}
              disabled={disabled}
              className={cn('w-36', field.className)}
            />
          ) : (
            <output htmlFor={id} className={cn('num text-subhead font-semibold', moved ? 'text-accent' : 'text-label')}>
              {display}
            </output>
          )}
          {moved ? (
            <button type="button" disabled={disabled} onClick={() => onChange(neutral!)} aria-label={`Reset ${label}`} className="flex size-7 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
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
          value={thumb}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-valuetext={display}
          className="relative z-10 h-7 w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 appearance-none bg-transparent [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-[0_1px_4px_rgb(0_0_0/0.35)] [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_1px_4px_rgb(0_0_0/0.35)] focus-visible:outline-none focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-accent-soft"
        />
      </div>
      {detail ? <p className="text-caption text-label-2">{detail}</p> : null}
    </div>
  );
}
