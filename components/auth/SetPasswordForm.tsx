'use client';

import Link from 'next/link';
import { startTransition, useActionState, type FormEvent } from 'react';

const keep = (action: (d: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  startTransition(() => action(data));
};
import { acceptInvite, completePasswordReset, type FormState } from '@/app/actions/auth';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';
import { AuthCard, FormError, FormNotice } from './AuthCard';

export function SetPasswordForm({ token, mode, name }: { token: string; mode: 'reset' | 'invite'; name?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'invite' ? acceptInvite : completePasswordReset, {});
  if (state.ok) {
    return (
      <AuthCard title={mode === 'invite' ? 'You’re all set' : 'Password changed'}>
        <div className="space-y-4">
          <FormNotice>{mode === 'invite' ? 'Your password is set.' : 'Your password has been changed and your other sessions were signed out.'}</FormNotice>
          <Link href="/login" className="flex min-h-12 w-full items-center justify-center rounded-[var(--radius-control)] bg-accent font-semibold text-accent-text hover:bg-accent-hover">
            Continue to sign in
          </Link>
        </div>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title={mode === 'invite' ? `Welcome${name ? `, ${name.split(' ')[0]}` : ''}` : 'Choose a new password'}
      subtitle="At least 12 characters. A short phrase of unrelated words is strong and easy to remember."
    >
      <form onSubmit={keep(action)} className="space-y-4" noValidate>
        <input type="hidden" name="token" value={token} />
        <TextField label="New password" name="password" type="password" autoComplete="new-password" required autoFocus minLength={12} error={state.fieldErrors?.password} />
        <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" required error={state.fieldErrors?.confirm} />
        <FormError>{state.error}</FormError>
        <Button type="submit" size="lg" loading={pending}>
          {mode === 'invite' ? 'Set password' : 'Change password'}
        </Button>
      </form>
    </AuthCard>
  );
}

export function LinkExpired({ mode }: { mode: 'reset' | 'invite' }) {
  return (
    <AuthCard title="This link has expired" subtitle={mode === 'invite' ? 'Invite links last 7 days and work once. Ask an Admin to send a new invite.' : 'Reset links last 30 minutes and work once.'}>
      {mode === 'reset' ? (
        <Link href="/forgot-password" className="flex min-h-12 w-full items-center justify-center rounded-[var(--radius-control)] bg-accent font-semibold text-accent-text hover:bg-accent-hover">
          Request a new link
        </Link>
      ) : (
        <Link href="/login" className="text-accent hover:underline">
          Back to sign in
        </Link>
      )}
    </AuthCard>
  );
}
