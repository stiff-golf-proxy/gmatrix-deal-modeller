'use server';

import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/session';
import { getSetting, setSetting } from '@/lib/settings';
import type { FormState } from './auth';

export async function saveSecuritySettings(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requirePermission('settings.edit');
  const before = await getSetting('security');
  const hours = Number(form.get('sessionIdleHours'));
  if (!Number.isFinite(hours) || hours < 0.5 || hours > 24) return { fieldErrors: { sessionIdleHours: 'Choose between 0.5 and 24 hours.' } };
  const after = await setSetting('security', { require2faForAdminAndManagement: form.get('require2fa') === 'on', sessionIdleHours: hours }, admin.id);
  await audit({ actorId: admin.id, actorLabel: admin.email, action: 'settings.security.updated', entityType: 'Setting', entityId: 'security', summary: 'Updated security settings', before, after });
  revalidatePath('/settings/security');
  return { ok: true, message: 'Saved.' };
}
