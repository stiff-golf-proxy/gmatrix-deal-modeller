import { prisma } from '@/lib/db';
import { can, ROLE_LABEL } from '@/lib/auth/permissions';
import { requirePermission } from '@/lib/session';
import { Badge } from '@/components/ui/Badge';
import { Group } from '@/components/ui/Grouped';
import { emailDelivers } from '@/lib/email';
import { SectionHeader } from './SectionHeader';
import { InviteForm, UserRowControls } from './UsersClient';

export async function UsersSection() {
  const me = await requirePermission('settings.view');
  const editable = can(me.role, 'users.manage');
  const users = await prisma.user.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }], select: { id: true, name: true, email: true, role: true, active: true, passwordHash: true, totpEnabled: true, lastLoginAt: true, _count: { select: { resellersManaged: true } } } });
  const emailConnected = emailDelivers();
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Users & Roles"
        summary={
          emailConnected
            ? 'There’s no public sign-up. Invite people by email; they set their own password.'
            : 'There’s no public sign-up. Email isn’t connected yet, so adding someone gives you a single-use setup link to send them yourself. They set their own password.'
        }
      />
      {editable ? (
        <Group header={emailConnected ? 'Invite someone' : 'Add someone'}>
          <div className="p-4">
            <InviteForm emailConnected={emailConnected} />
          </div>
        </Group>
      ) : null}
      <Group header={`${users.length} ${users.length === 1 ? 'person' : 'people'}`}>
        {users.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
              <div className="flex flex-wrap items-center gap-2 text-body">
                <span className={u.active ? '' : 'text-label-2 line-through'}>{u.name}</span>
                {!u.passwordHash ? <Badge tone="caution">Invited</Badge> : null}
                {u.totpEnabled ? <Badge tone="positive">2FA</Badge> : null}
              </div>
              <div className="truncate text-footnote text-label-2">
                {u.email}
                {u._count.resellersManaged ? ` · manages ${u._count.resellersManaged} reseller${u._count.resellersManaged === 1 ? '' : 's'}` : ''}
              </div>
            </div>
            {editable ? <UserRowControls id={u.id} role={u.role} active={u.active} isSelf={u.id === me.id} hasPassword={!!u.passwordHash} /> : <span className="text-subhead text-label-2">{ROLE_LABEL[u.role]}</span>}
          </div>
        ))}
      </Group>
    </div>
  );
}
