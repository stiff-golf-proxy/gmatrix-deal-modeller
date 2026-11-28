'use client';

import { forwardRef, useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
  hint?: ReactNode;
}

/** A labelled field with inline, plain-language validation (never a modal). */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField({ label, error: errorProp, hint, className, id, onChange, ...rest }, ref) {
  const autoId = useId();
  // Hide a field's error as soon as the user starts correcting it; a new submit brings it back if still wrong.
  const [error, setError] = useState(errorProp);
  useEffect(() => setError(errorProp), [errorProp]);
  const inputId = id ?? autoId;
  const msgId = `${inputId}-msg`;
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={inputId} className="block px-1 text-footnote font-medium text-label-2">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          if (error) setError(null);
          onChange?.(e);
        }}
        aria-describedby={error || hint ? msgId : undefined}
        className={cn(
          'block min-h-11 w-full rounded-[var(--radius-control)] border bg-surface px-3.5 text-body text-label placeholder:text-label-3 transition-colors duration-150 focus:outline-none focus-visible:outline-none focus:border-accent focus:ring-4 focus:ring-accent-soft',
          error ? 'border-negative' : 'border-separator-strong',
        )}
        {...rest}
      />
      {error ? (
        <p id={msgId} role="alert" className="px-1 text-footnote text-negative">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="px-1 text-footnote text-label-2">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
