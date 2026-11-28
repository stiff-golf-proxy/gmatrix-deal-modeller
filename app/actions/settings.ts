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

const optionalNumber = (v: FormDataEntryValue | null) => {
  const t = String(v ?? '').replace(/[\s ,R%]/gi, '');
  return t === '' ? null : Number(t);
};

export async function saveApprovalRules(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requirePermission('settings.edit');
  const before = await getSetting('approvalRules');
  const minGrossMarginPct = optionalNumber(form.get('minGrossMarginPct'));
  const maxPeakCash = optionalNumber(form.get('maxPeakCash'));
  const tcvThreshold = optionalNumber(form.get('tcvThreshold'));
  const fieldErrors: Record<string, string> = {};
  if (minGrossMarginPct !== null && (!Number.isFinite(minGrossMarginPct) || minGrossMarginPct < -100 || minGrossMarginPct > 100)) fieldErrors.minGrossMarginPct = 'Enter a percentage between -100 and 100, or leave blank for no floor.';
  if (maxPeakCash !== null && (!Number.isFinite(maxPeakCash) || maxPeakCash < 0)) fieldErrors.maxPeakCash = 'Enter an amount in rand, or leave blank for no limit.';
  if (tcvThreshold !== null && (!Number.isFinite(tcvThreshold) || tcvThreshold < 0)) fieldErrors.tcvThreshold = 'Enter an amount in rand, or leave blank for no threshold.';
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  const after = await setSetting('approvalRules', { minGrossMarginPct, maxPeakCash, tcvThreshold, autoSendOnApproval: form.get('autoSendOnApproval') === 'on' }, admin.id);
  await audit({ actorId: admin.id, actorLabel: admin.email, action: 'settings.approval_rules.updated', entityType: 'Setting', entityId: 'approvalRules', summary: 'Updated approval rules', before, after });
  revalidatePath('/settings/approval-rules');
  return { ok: true, message: 'Saved. New submissions use these limits.' };
}
