'use client';

import { UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { changeDealOwner } from '@/app/actions/deals';
import { FormError } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';

export interface OwnerOption {
  id: string;
  name: string;
  roleLabel: string;
}

const selectCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label';

/** Hand the deal to someone else. Shown to the owner, Admin and Management. */
export function OwnerControl({ dealId, ownerId, ownerName, options, reseller, label }: { dealId: string; ownerId: string; ownerName: string; options: OwnerOption[]; reseller: string | null; label?: string }) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const others = options.filter((o) => o.id !== ownerId);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTo('');
          setError(null);
          setOpen(true);
        }}
        className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-medium text-label hover:bg-separator"
      >
        <UserRound className="size-4 text-label-2" aria-hidden />
        {label ? <span className="flex-1 text-left">{label}</span> : null}
        <span className={label ? 'text-label-2' : undefined}>{ownerName}</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Change owner" subtitle={`Owned by ${ownerName}. The new owner can edit the deal and sees it in their pipeline. Earlier versions move with it.`}>
        <div className="space-y-5">
          <div>
            <label htmlFor="owner-to" className="mb-1 block px-1 text-footnote font-medium text-label-2">
              New owner
            </label>
            <select id="owner-to" value={to} onChange={(e) => setTo(e.target.value)} className={selectCls}>
              <option value="">Choose someone</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {o.roleLabel}
                </option>
              ))}
            </select>
            {reseller ? <p className="mt-1.5 px-1 text-footnote text-label-2">This deal goes through {reseller}. A Sales user can only own it if they are that reseller’s account manager.</p> : null}
          </div>
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!to}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await changeDealOwner(dealId, to);
                  if (!r.ok) return setError(r.error);
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              Change owner
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
