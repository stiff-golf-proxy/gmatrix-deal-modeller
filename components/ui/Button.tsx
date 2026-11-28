import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from './cn';

type Variant = 'primary' | 'secondary' | 'plain' | 'destructive';
type Size = 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-text hover:bg-accent-hover',
  secondary: 'bg-surface-2 text-accent hover:bg-separator',
  plain: 'bg-transparent text-accent hover:bg-accent-soft',
  destructive: 'bg-negative-soft text-negative hover:bg-negative/15',
};

// 44px minimum touch target (brief §12.4).
const sizes: Record<Size, string> = {
  md: 'min-h-11 px-4 text-subhead font-semibold',
  lg: 'min-h-12 px-5 text-body font-semibold w-full',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, disabled, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] transition-[background-color,transform,opacity] duration-200 ease-[var(--ease-spring)] active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 select-none',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden /> : null}
      {children}
    </button>
  );
});
