'use client';

import { Columns3 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { startOptionsModel } from '@/app/actions/options';
import { Button } from '@/components/ui/Button';

/** Offered on a deal with no options model yet: three options from the scenario's units and cost. */
export function StartOptions({ dealId }: { dealId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] bg-surface px-4 py-3 shadow-card">
      <Columns3 className="size-5 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 flex-1 text-subhead">
        <span className="font-semibold">Compare three options</span>
        <span className="text-label-2"> · combined, lease or sale on one set of costs, with gross profit split into hardware and service, and a PDF.</span>
        {error ? <span className="block text-negative">{error}</span> : null}
      </p>
      <Button
        variant="secondary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await startOptionsModel(dealId);
            if (r.ok) router.refresh();
            else setError(r.error);
          })
        }
      >
        Start options
      </Button>
    </div>
  );
}
