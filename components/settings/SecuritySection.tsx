import { can } from '@/lib/auth/permissions';
import { requirePermission } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { SectionHeader } from './SectionHeader';
import { SecurityForm } from './SecurityForm';

export async function SecuritySection() {
  const me = await requirePermission('settings.view');
  const s = await getSetting('security');
  return (
    <div className="space-y-8">
      <SectionHeader title="Security" summary="Applies to everyone. Only Admin can change it." />
      <SecurityForm initial={s} editable={can(me.role, 'settings.edit')} />
    </div>
  );
}
