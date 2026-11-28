import { can } from '@/lib/auth/permissions';
import { requirePermission } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { ApprovalRulesForm } from './ApprovalRulesForm';
import { SectionHeader } from './SectionHeader';

export async function ApprovalRulesSection() {
  const me = await requirePermission('settings.view');
  const rules = await getSetting('approvalRules');
  return (
    <div className="space-y-8">
      <SectionHeader title="Approval Rules" summary="When a deal needs Management sign-off before it can go to DraftSmith." />
      <ApprovalRulesForm initial={rules} editable={can(me.role, 'settings.edit')} />
    </div>
  );
}
