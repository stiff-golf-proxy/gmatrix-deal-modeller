'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { inviteUser, updateUser, type FormState } from '@/app/actions/auth';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';

const ROLES = [
  { v: 'SALES', l: 'Sales' },
  { v: 'MANAGEMENT', l: 'Management' },
  { v: 'ADMIN', l: 'Admin' },
] as const;

const selectCls = 'min-h-11 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-subhead text-label';

export function InviteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(inviteUser, {});
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, router]);
  return (
    <form ref={formRef} action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <TextField label="Name" name="name" autoComplete="off" error={state.fieldErrors?.name} />
      <TextField label="Work email" name="email" type="email" autoComplete="off" error={state.fieldErrors?.email} />
      <div className="space-y-1.5">
        <label htmlFor="invite-role" className="block px-1 text-footnote font-medium text-label-2">
          Role
        </label>
        <select id="invite-role" name="role" defaultValue="SALES" className={`${selectCls} w-full`}>
          {ROLES.map((r) => (
            <option key={r.v} value={r.v}>
              {r.l}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-end">
        <Button type="submit" loading={pending}>
          Send invite
        </Button>
      </div>
      <div className="sm:col-span-2">
        <FormError>{state.error}</FormError>
        <FormNotice>{state.message}</FormNotice>
        {state.link ? <p className="num mt-2 select-all break-all rounded-[var(--radius-control)] bg-surface-2 px-3.5 py-2.5 font-mono text-footnote">{state.link}</p> : null}
      </div>
    </form>
  );
}

export function UserRowControls({ id, role, active, isSelf }: { id: string; role: string; active: boolean; isSelf: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const run = (patch: Parameters<typeof updateUser>[1]) =>
    start(async () => {
      const r = await updateUser(id, patch);
      setError('error' in r && r.error ? r.error : null);
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Role" value={role} disabled={pending || isSelf} onChange={(e) => run({ role: e.target.value as 'ADMIN' | 'MANAGEMENT' | 'SALES' })} className={selectCls}>
        {ROLES.map((r) => (
          <option key={r.v} value={r.v}>
            {r.l}
          </option>
        ))}
      </select>
      {!isSelf ? (
        <Button variant={active ? 'plain' : 'secondary'} disabled={pending} onClick={() => run({ active: !active })}>
          {active ? 'Deactivate' : 'Reactivate'}
        </Button>
      ) : null}
      {error ? <span role="alert" className="text-footnote text-negative">{error}</span> : null}
    </div>
  );
}
