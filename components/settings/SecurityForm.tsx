'use client';

import { useActionState } from 'react';
import { saveSecuritySettings } from '@/app/actions/settings';
import type { FormState } from '@/app/actions/auth';
import { FormNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { Group } from '@/components/ui/Grouped';
import { TextField } from '@/components/ui/TextField';

export function SecurityForm({ initial, editable }: { initial: { require2faForAdminAndManagement: boolean; sessionIdleHours: number }; editable: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSecuritySettings, {});
  return (
    <form action={action} className="space-y-8">
      <fieldset disabled={!editable} className="space-y-8">
        <Group footer="Admin and Management users without two-factor will be asked to set it up the next time they open the app.">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 px-4 py-2.5">
            <span>Require two-factor for Admin and Management</span>
            <input type="checkbox" name="require2fa" defaultChecked={initial.require2faForAdminAndManagement} className="size-5 accent-[var(--accent)]" />
          </label>
        </Group>
        <Group footer="Signed-in sessions end after this long without activity. Takes effect on the next deploy (SESSION_IDLE_HOURS).">
          <div className="p-4">
            <TextField label="Session timeout (hours)" name="sessionIdleHours" type="number" step="0.5" min="0.5" max="24" defaultValue={initial.sessionIdleHours} error={state.fieldErrors?.sessionIdleHours} className="max-w-48" />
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
        <p className="text-footnote text-label-2">You can view these settings. Only Admin can change them.</p>
      )}
    </form>
  );
}
