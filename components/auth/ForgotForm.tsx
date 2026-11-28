'use client';

import Link from 'next/link';
import { startTransition, useActionState, type FormEvent } from 'react';

const keep = (action: (d: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  startTransition(() => action(data));
};
import { requestPasswordReset, type FormState } from '@/app/actions/auth';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';
import { AuthCard, FormNotice } from './AuthCard';

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestPasswordReset, {});
  return (
    <AuthCard title="Reset password" subtitle="We’ll email you a link to choose a new one." footer={<Link href="/login" className="text-accent hover:underline">Back to sign in</Link>}>
      {state.ok ? (
        <FormNotice>{state.message}</FormNotice>
      ) : (
        <form onSubmit={keep(action)} className="space-y-4" noValidate>
          <TextField label="Email" name="email" type="email" autoComplete="username" required autoFocus error={state.fieldErrors?.email} />
          <Button type="submit" size="lg" loading={pending}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
