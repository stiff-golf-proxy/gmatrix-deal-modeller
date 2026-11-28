import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** One sentence that explains the next action, and a single primary button (brief §12.3). */
export function EmptyState({ icon: Icon, title, message, action }: { icon: LucideIcon; title: string; message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-surface-2 text-label-2">
        <Icon className="size-7" strokeWidth={1.5} aria-hidden />
      </div>
      <h2 className="text-title-3 font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-sm text-subhead text-label-2">{message}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
