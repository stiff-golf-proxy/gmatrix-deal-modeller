import type { Metadata } from 'next';
import { LinkExpired, SetPasswordForm } from '@/components/auth/SetPasswordForm';
import { findLiveToken } from '@/lib/auth/tokens';

export const metadata: Metadata = { title: 'Choose a new password', referrer: 'no-referrer' };

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await findLiveToken(token, 'PASSWORD_RESET');
  return t ? <SetPasswordForm token={token} mode="reset" /> : <LinkExpired mode="reset" />;
}
