import { notFound } from 'next/navigation';
import { AccountSection } from '@/components/settings/AccountSection';
import { SectionHeader } from '@/components/settings/SectionHeader';
import { SecuritySection } from '@/components/settings/SecuritySection';
import { SETTINGS_SECTIONS } from '@/components/settings/sections';
import { UsersSection } from '@/components/settings/UsersSection';
import { ProductsSection } from '@/components/settings/ProductsSection';
import { ApprovalRulesSection } from '@/components/settings/ApprovalRulesSection';
import { AuditSection } from '@/components/settings/AuditSection';
import { AgreementsSection } from '@/components/settings/AgreementsSection';
import { DraftSmithSection } from '@/components/settings/DraftSmithSection';
import { OverheadsSection } from '@/components/settings/OverheadsSection';
import { AdvisorSection } from '@/components/settings/AdvisorSection';
import { EmptyState } from '@/components/ui/EmptyState';
import { can } from '@/lib/auth/permissions';
import { requireUser } from '@/lib/session';

export default async function SettingsSectionPage({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<{ required?: string; q?: string; category?: string; page?: string; tab?: string; testDeal?: string; template?: string }> }) {
  const [{ section }, { required, q, category, page, tab, testDeal, template }] = await Promise.all([params, searchParams]);
  const meta = SETTINGS_SECTIONS.find((s) => s.slug === section);
  if (!meta) notFound();
  const user = await requireUser({ allowWithout2fa: section === 'account' });
  if (meta.view && !can(user.role, meta.view)) notFound();

  if (section === 'account') return <AccountSection required={required === '2fa'} />;
  if (section === 'users') return <UsersSection />;
  if (section === 'security') return <SecuritySection />;
  if (section === 'products') return <ProductsSection />;
  if (section === 'approval-rules') return <ApprovalRulesSection />;
  if (section === 'agreements') return <AgreementsSection tab={tab} testDeal={testDeal} template={template} />;
  if (section === 'draftsmith') return <DraftSmithSection />;
  if (section === 'overheads') return <OverheadsSection />;
  if (section === 'advisor') return <AdvisorSection />;
  if (section === 'audit') return <AuditSection q={q} category={category} page={Math.max(1, Number(page) || 1)} />;

  return (
    <div>
      <SectionHeader title={meta.label} summary={meta.summary} />
      <div className="rounded-[var(--radius-card)] bg-surface shadow-card">
        <EmptyState icon={meta.icon} title="Coming in a later step" message={`${meta.label} is built in step ${meta.step} of the build order.`} />
      </div>
    </div>
  );
}
