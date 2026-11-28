import { AlertTriangle, CheckCircle2, Clock, MinusCircle, type LucideIcon } from 'lucide-react';
import { cn } from './cn';

type Tone = 'positive' | 'negative' | 'caution' | 'neutral';

const tones: Record<Tone, { cls: string; icon: LucideIcon }> = {
  positive: { cls: 'bg-positive-soft text-positive', icon: CheckCircle2 },
  negative: { cls: 'bg-negative-soft text-negative', icon: AlertTriangle },
  caution: { cls: 'bg-caution-soft text-caution', icon: Clock },
  neutral: { cls: 'bg-surface-2 text-label-2', icon: MinusCircle },
};

/** Status is never colour alone: every badge carries an icon and a label (brief §12.2). */
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  const { cls, icon: Icon } = tones[tone];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-semibold', cls, className)}>
      <Icon className="size-3.5" strokeWidth={2} aria-hidden />
      {children}
    </span>
  );
}
