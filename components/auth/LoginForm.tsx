'use client';

import Link from 'next/link';
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from 'react';
import { login, type FormState } from '@/app/actions/auth';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';
import { AuthCard, FormError } from './AuthCard';

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(login, {});
  const totpRef = useRef<HTMLInputElement>(null);
  const showTotp = !!state.needsTotp;
  useEffect(() => {
    if (showTotp) totpRef.current?.focus();
  }, [showTotp]);
  // Submit without React's automatic form reset, so a failed attempt (or the 2FA step) keeps the
  // email and password the user typed.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };

  return (
    <AuthCard
      title={showTotp ? 'Enter your code' : 'Sign in'}
      subtitle={showTotp ? 'Open your authenticator app and enter the 6-digit code for G Matrix.' : 'Use your work email and password.'}
      footer={
        <Link href="/forgot-password" className="text-accent hover:underline">
          Forgot password?
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={next ?? '/start'} />
        <div className={showTotp ? 'sr-only' : 'space-y-4'} aria-hidden={showTotp || undefined}>
          <TextField label="Email" name="email" type="email" autoComplete="username" required autoFocus tabIndex={showTotp ? -1 : undefined} />
          <TextField label="Password" name="password" type="password" autoComplete="current-password" required tabIndex={showTotp ? -1 : undefined} />
        </div>
        {showTotp ? (
          <TextField ref={totpRef} label="Authentication code" name="totp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="123 456" required />
        ) : null}
        <FormError>{state.error}</FormError>
        <Button type="submit" size="lg" loading={pending}>
          {showTotp ? 'Verify' : 'Sign in'}
        </Button>
      </form>
    </AuthCard>
  );
}
