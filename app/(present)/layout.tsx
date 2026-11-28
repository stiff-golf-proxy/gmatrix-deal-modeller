import { AdvisorPanel } from '@/components/advisor/AdvisorPanel';
import { requireUser } from '@/lib/session';

/** Customer mode: no sidebar, no internal chrome — just the proposal, large. Still behind login. */
export default async function PresentLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <>
      <main className="min-h-dvh px-4 py-6 sm:px-8 sm:py-10">{children}</main>
      <AdvisorPanel customerMode />
    </>
  );
}
