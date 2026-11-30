import { SettingsNav } from '@/components/settings/SettingsNav';
import { SETTINGS_SECTIONS } from '@/components/settings/sections';
import { can } from '@/lib/auth/permissions';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Settings' };

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ allowWithout2fa: true });
  const visible = SETTINGS_SECTIONS.filter((s) => !s.view || can(user.role, s.view)).map((s) => s.slug);
  return (
    <div className="mx-auto flex max-w-6xl gap-8 pt-6">
      <div className="hidden w-64 shrink-0 md:block">
        <h1 className="mb-4 px-2.5 text-title-2 font-bold">Settings</h1>
        <SettingsNav visible={visible} />
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
