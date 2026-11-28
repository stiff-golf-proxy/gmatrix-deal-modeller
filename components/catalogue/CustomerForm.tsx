'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef } from 'react';
import { saveCustomer } from '@/app/actions/catalogue';
import type { FormState } from '@/app/actions/auth';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { submitKeepingValues } from '@/components/ui/form';

export interface CustomerData {
  id: string;
  companyName: string;
  registrationNo: string | null;
  vatNo: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  physicalAddress: string | null;
}

/** Add / edit a customer. Only what's needed for deals and agreements (POPIA: data minimisation). */
export function CustomerForm({ customer: c, onDone, onCreated }: { customer: CustomerData | null; onDone: () => void; onCreated?: (id: string) => void }) {
  const [state, action, pending] = useActionState<FormState & { id?: string }, FormData>(saveCustomer, {});
  const router = useRouter();
  const e = state.fieldErrors ?? {};
  const cb = useRef({ onDone, onCreated, isNew: !c });
  cb.current = { onDone, onCreated, isNew: !c };
  // Run once per successful save (not on every re-render the refresh causes).
  useEffect(() => {
    if (!state.ok) return;
    router.refresh();
    if (cb.current.isNew && state.id && cb.current.onCreated) cb.current.onCreated(state.id);
    const t = setTimeout(() => cb.current.onDone(), 700);
    return () => clearTimeout(t);
  }, [state, router]);
  return (
    <form onSubmit={submitKeepingValues(action)} className="space-y-6" noValidate>
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <fieldset className="space-y-4">
        <legend className="mb-3 px-1 text-footnote uppercase tracking-[0.02em] text-label-2">Company</legend>
        <TextField label="Company name" name="companyName" defaultValue={c?.companyName} error={e.companyName} autoComplete="organization" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Registration number" name="registrationNo" defaultValue={c?.registrationNo ?? ''} error={e.registrationNo} placeholder="2011/004512/07" autoComplete="off" />
          <TextField label="VAT number" name="vatNo" defaultValue={c?.vatNo ?? ''} error={e.vatNo} placeholder="4120256789" inputMode="numeric" autoComplete="off" />
        </div>
        <TextField label="Physical address" name="physicalAddress" defaultValue={c?.physicalAddress ?? ''} error={e.physicalAddress} autoComplete="street-address" />
      </fieldset>
      <fieldset className="space-y-4">
        <legend className="mb-3 px-1 text-footnote uppercase tracking-[0.02em] text-label-2">Main contact</legend>
        <TextField label="Name" name="contactPerson" defaultValue={c?.contactPerson ?? ''} error={e.contactPerson} autoComplete="name" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Email" name="email" type="email" defaultValue={c?.email ?? ''} error={e.email} autoComplete="email" />
          <TextField label="Phone" name="phone" type="tel" defaultValue={c?.phone ?? ''} error={e.phone} autoComplete="tel" />
        </div>
      </fieldset>
      <p className="px-1 text-footnote text-label-2">Only the registration number, VAT number and address are needed for contracts. Leave anything you don’t have blank.</p>
      <FormError>{state.error}</FormError>
      <FormNotice>{state.message}</FormNotice>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {c ? 'Save' : 'Add customer'}
        </Button>
      </div>
    </form>
  );
}
