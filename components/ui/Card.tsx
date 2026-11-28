import type { ReactNode } from 'react';
import { cn } from './cn';

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-[var(--radius-card)] bg-surface p-5 shadow-card', className)}>{children}</div>;
}

/** The one number that matters, with a label and optional supporting line (brief §12.1 Clarity). */
export function Stat({ label, value, detail, tone, size = 'md' }: { label: string; value: ReactNode; detail?: ReactNode; tone?: 'positive' | 'negative' | 'caution'; size?: 'md' | 'hero' }) {
  const toneClass = tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : tone === 'caution' ? 'text-caution' : 'text-label';
  return (
    <div className="space-y-1">
      <div className="text-footnote font-medium text-label-2">{label}</div>
      <div className={cn('num font-semibold tracking-tight', size === 'hero' ? 'text-[56px] leading-[60px]' : 'text-title-2', toneClass)}>{value}</div>
      {detail ? <div className="text-footnote text-label-2">{detail}</div> : null}
    </div>
  );
}
