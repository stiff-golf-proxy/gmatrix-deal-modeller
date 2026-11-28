'use client';

import Image from 'next/image';
import { useActionState, useState, useTransition } from 'react';
import { confirmTotpEnrolment, disableTotp, startTotpEnrolment, type FormState } from '@/app/actions/auth';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';

export function TwoFactorPanel({ enabled, mandatory }: { enabled: boolean; mandatory: boolean }) {
  const [enrol, setEnrol] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [starting, startTransition] = useTransition();
  const [confirmState, confirmAction, confirming] = useActionState<FormState, FormData>(confirmTotpEnrolment, {});
  const [disableState, disableAction, disabling] = useActionState<FormState, FormData>(disableTotp, {});

  if (confirmState.ok) return <FormNotice>{confirmState.message}</FormNotice>;
  if (disableState.ok) return <FormNotice>{disableState.message}</FormNotice>;

  if (enabled) {
    if (mandatory) return <p className="text-subhead text-label-2">Required for your role, so it can’t be turned off.</p>;
    return (
      <form action={disableAction} className="max-w-sm space-y-3">
        <TextField label="Password" name="password" type="password" autoComplete="current-password" error={disableState.fieldErrors?.password} />
        <TextField label="Current code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={disableState.fieldErrors?.code} />
        <FormError>{disableState.error}</FormError>
        <Button type="submit" variant="destructive" loading={disabling}>
          Turn off two-factor
        </Button>
      </form>
    );
  }

  if (!enrol) {
    return (
      <Button variant="secondary" loading={starting} onClick={() => startTransition(async () => setEnrol(await startTotpEnrolment()))}>
        Set up two-factor
      </Button>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[220px_1fr]">
      <div className="space-y-2">
        <Image src={enrol.qrDataUrl} alt="QR code for your authenticator app" width={220} height={220} unoptimized className="rounded-[var(--radius-control)] bg-white p-2" />
        <p className="text-caption text-label-2">
          Can’t scan? Enter this key: <span className="num break-all font-mono text-label">{enrol.secret.match(/.{1,4}/g)?.join(' ')}</span>
        </p>
      </div>
      <form action={confirmAction} className="space-y-3">
        <p className="text-subhead">Scan the code with your authenticator app, then enter the 6-digit code it shows.</p>
        <TextField label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus error={confirmState.fieldErrors?.code} />
        <FormError>{confirmState.error}</FormError>
        <Button type="submit" loading={confirming}>
          Turn on
        </Button>
      </form>
    </div>
  );
}
