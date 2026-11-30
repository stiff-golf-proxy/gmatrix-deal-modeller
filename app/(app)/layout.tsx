import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { logout } from '@/app/actions/auth';
import { AdvisorPanel } from '@/components/advisor/AdvisorPanel';
import { Sidebar, TabBar } from '@/components/shell/Sidebar';
import { can, ROLE_LABEL } from '@/lib/auth/permissions';
import { NAV } from '@/components/shell/nav';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ allowWithout2fa: true });
  const security = await getSetting('security');
  const path = (await headers()).get('x-pathname') ?? '';
  // Admin can make 2FA mandatory for Admin and Management (brief §13.1).
  if (security.require2faForAdminAndManagement && user.role !== 'SALES' && !user.totpEnabled && !path.startsWith('/settings/account')) {
    redirect('/settings/account?required=2fa');
  }
  const allowed = NAV.filter((n) => !n.permission || can(user.role, n.permission)).map((n) => n.href);
  const waiting = allowed.includes('/approvals') ? await prisma.approval.count({ where: { status: 'PENDING' } }) : 0;
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-surface focus:px-4 focus:py-2">
        Skip to content
      </a>
      <Sidebar user={{ name: user.name, roleLabel: ROLE_LABEL[user.role] }} signOutAction={logout} allowed={allowed} badges={{ '/approvals': waiting }} />
      <main id="main" className="min-w-0 flex-1 px-4 pb-24 md:px-8 md:pb-12">
        {children}
      </main>
      <TabBar />
      <AdvisorPanel />
    </div>
  );
}
