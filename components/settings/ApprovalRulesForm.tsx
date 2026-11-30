'use client';

import { useActionState } from 'react';
import { saveApprovalRules } from '@/app/actions/settings';
import type { FormState } from '@/app/actions/auth';
import { FormNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { Group } from '@/components/ui/Grouped';
import { TextField } from '@/components/ui/TextField';
import { Toggle } from '@/components/ui/Toggle';
import { submitKeepingValues } from '@/components/ui/form';

export function ApprovalRulesForm({ initial, editable }: { initial: { minGrossMarginPct: number | null; maxPeakCash: number | null; tcvThreshold: number | null; autoSendOnApproval: boolean }; editable: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveApprovalRules, {});
  const e = state.fieldErrors ?? {};
  const v = (n: number | null) => (n === null ? '' : String(n));
  return (
    <form onSubmit={submitKeepingValues(action)} className="space-y-8" noValidate>
      <fieldset disabled={!editable} className="space-y-8">
        <Group header="A deal needs approval (Admin or Management) if…" footer="Leave a field blank to switch that rule off. Deals within every limit are approved automatically when submitted.">
          <div className="grid gap-4 p-4 sm:grid-cols-3">
            <TextField label="Gross margin is below (%)" name="minGrossMarginPct" inputMode="decimal" defaultValue={v(initial.minGrossMarginPct)} error={e.minGrossMarginPct} />
            <TextField label="Peak cash need is above (R)" name="maxPeakCash" inputMode="decimal" defaultValue={v(initial.maxPeakCash)} error={e.maxPeakCash} />
            <TextField label="Contract value is above (R)" name="tcvThreshold" inputMode="decimal" defaultValue={v(initial.tcvThreshold)} error={e.tcvThreshold} />
          </div>
        </Group>
        <Group footer="When on, approved deals go to DraftSmith straight away (arrives with the DraftSmith integration in step 9).">
          <div className="px-4 py-1">
            <Toggle name="autoSendOnApproval" label="Send to DraftSmith on approval" defaultChecked={initial.autoSendOnApproval} />
          </div>
        </Group>
      </fieldset>
      {editable ? (
        <div className="flex items-center gap-4">
          <Button type="submit" loading={pending}>
            Save
          </Button>
          <FormNotice>{state.message}</FormNotice>
        </div>
      ) : (
        <p className="text-footnote text-label-2">You can view these rules. Only Admin can change them.</p>
      )}
    </form>
  );
}
