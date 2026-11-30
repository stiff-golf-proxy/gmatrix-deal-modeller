import { signOutEverywhere } from '@/app/actions/auth';
import { Button } from '@/components/ui/Button';
import { Group, Row } from '@/components/ui/Grouped';
import { Badge } from '@/components/ui/Badge';
import { ROLE_LABEL } from '@/lib/auth/permissions';
import { requireUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { SectionHeader } from './SectionHeader';
import { TwoFactorPanel } from './TwoFactorPanel';

export async function AccountSection({ required }: { required?: boolean }) {
  const user = await requireUser({ allowWithout2fa: true });
  const security = await getSetting('security');
  const mandatory = security.require2faForAdminAndManagement && user.role !== 'SALES';
  return (
    <div className="space-y-8">
      <SectionHeader title="Your Account" />
      {required && !user.totpEnabled ? (
        <p role="alert" className="rounded-[var(--radius-card)] bg-caution-soft px-4 py-3 text-subhead text-caution">
          Two-factor authentication is required for {ROLE_LABEL[user.role]} users. Set it up below to continue.
        </p>
      ) : null}
      <Group>
        <Row label="Name" value={user.name} />
        <Row label="Email" value={user.email} />
        <Row label="Role" value={ROLE_LABEL[user.role]} />
      </Group>
      <Group header="Two-factor authentication" footer="Use an authenticator app such as 1Password, Google Authenticator or Microsoft Authenticator.">
        <Row label="Status">{user.totpEnabled ? <Badge tone="positive">On</Badge> : <Badge>Off</Badge>}</Row>
        <div className="px-4 py-4">
          <TwoFactorPanel enabled={user.totpEnabled} mandatory={mandatory} />
        </div>
      </Group>
      <Group header="Devices" footer="Signs you out everywhere, including this browser. You’ll need to sign in again.">
        <div className="px-4 py-3">
          <form action={signOutEverywhere}>
            <Button type="submit" variant="destructive">
              Sign out of all devices
            </Button>
          </form>
        </div>
      </Group>
      <Group header="Password">
        <div className="px-4 py-3 text-subhead text-label-2">
          To change your password, sign out and use <span className="text-label">Forgot password?</span> — the link is sent to {user.email}.
        </div>
      </Group>
    </div>
  );
}
