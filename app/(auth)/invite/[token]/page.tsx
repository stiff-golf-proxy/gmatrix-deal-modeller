import type { Metadata } from 'next';
import { LinkExpired, SetPasswordForm } from '@/components/auth/SetPasswordForm';
import { findLiveToken } from '@/lib/auth/tokens';

export const metadata: Metadata = { title: 'Accept invite', referrer: 'no-referrer' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await findLiveToken(token, 'INVITE');
  return t ? <SetPasswordForm token={token} mode="invite" name={t.user.name} /> : <LinkExpired mode="invite" />;
}
