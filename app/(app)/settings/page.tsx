import { SettingsNav } from '@/components/settings/SettingsNav';
import { SETTINGS_SECTIONS } from '@/components/settings/sections';
import { AccountSection } from '@/components/settings/AccountSection';
import { can } from '@/lib/auth/permissions';
import { requireUser } from '@/lib/session';

/** Phone: the category list. Desktop: the list is already in the left column, so show Your Account. */
export default async function SettingsIndex() {
  const user = await requireUser();
  const visible = SETTINGS_SECTIONS.filter((s) => !s.view || can(user.role, s.view)).map((s) => s.slug);
  return (
    <>
      <div className="md:hidden">
        <h1 className="mb-4 text-large-title font-bold">Settings</h1>
        <div className="rounded-[var(--radius-card)] bg-surface p-2 shadow-card">
          <SettingsNav visible={visible} />
        </div>
      </div>
      <div className="hidden md:block">
        <AccountSection />
      </div>
    </>
  );
}
