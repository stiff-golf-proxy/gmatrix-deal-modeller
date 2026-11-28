import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/session';

/**
 * Where people land after signing in (decided in design review):
 * Sales → Pipeline; Admin and Management → Overview (Overhead Coverage).
 * Everyone can still open either page from the sidebar.
 */
export default async function StartPage() {
  const user = await requireUser();
  redirect(user.role === 'SALES' ? '/pipeline' : '/');
}
