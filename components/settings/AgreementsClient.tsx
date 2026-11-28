'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setRuleActive, setTemplateActive, syncTemplates, testDraftSmithConnection } from '@/app/actions/agreements';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';

type R = { ok: true; message: string } | { ok: false; error: string };

function useAction() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<R>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      router.refresh();
    });
  const feedback = msg ? msg.ok ? <FormNotice>{msg.text}</FormNotice> : <FormError>{msg.text}</FormError> : null;
  return { pending, run, feedback };
}

export function SyncButton() {
  const { pending, run, feedback } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" onClick={() => run(syncTemplates)} loading={pending}>
        <RefreshCw className="size-4" aria-hidden /> Sync from DraftSmith
      </Button>
      {feedback}
    </div>
  );
}

export function ActiveSwitch({ id, active, kind, label, editable }: { id: string; active: boolean; kind: 'template' | 'rule'; label: string; editable: boolean }) {
  const { pending, run } = useAction();
  return (
    <input
      type="checkbox"
      role="switch"
      aria-label={`${label} active`}
      checked={active}
      disabled={!editable || pending}
      onChange={(e) => run(() => (kind === 'template' ? setTemplateActive(id, e.target.checked) : setRuleActive(id, e.target.checked)))}
      className="size-5 shrink-0 accent-[var(--accent)]"
    />
  );
}

export function TestConnection() {
  const { pending, run, feedback } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" onClick={() => run(testDraftSmithConnection)} loading={pending}>
        Test connection
      </Button>
      {feedback}
    </div>
  );
}
