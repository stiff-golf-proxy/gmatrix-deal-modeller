'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { startProgramme } from '@/app/actions/programme';
import { Button } from '@/components/ui/Button';

export function StartProgramme({ dealId }: { dealId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await startProgramme(dealId);
            if (r.ok) router.refresh();
            else setError(r.error);
          })
        }
      >
        Start a programme model
      </Button>
      {error ? <p className="text-footnote text-negative">{error}</p> : null}
    </div>
  );
}
