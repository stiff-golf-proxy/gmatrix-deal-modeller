import type { LucideIcon } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from './PageHeader';

/** Placeholder for screens waiting on design review (brief §12.4). */
export function ComingNext({ title, subtitle, icon, message, step }: { title: string; subtitle?: string; icon: LucideIcon; message: string; step: string }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <EmptyState icon={icon} title="Designed, not yet built" message={`${message} Scheduled for build step ${step}, after the design spec is reviewed.`} />
    </>
  );
}
