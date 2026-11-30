import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { assertCan, type Permission, type Role } from './auth/permissions';
import { getSetting } from './settings';

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  totpEnabled: boolean;
}

export class TwoFactorRequired extends Error {
  constructor() {
    super('Two-factor authentication is required for your role. Set it up under Settings → Your Account.');
  }
}

let securityCache: { at: number; require2fa: boolean } | null = null;

/** Admin can make 2FA mandatory for Admin and Management (brief §13.1). Cached for 30 s. */
export async function needsTwoFactor(u: Pick<CurrentUser, 'role' | 'totpEnabled'>): Promise<boolean> {
  if (u.role === 'SALES' || u.totpEnabled) return false;
  if (!securityCache || Date.now() - securityCache.at > 30_000) securityCache = { at: Date.now(), require2fa: (await getSetting('security')).require2faForAdminAndManagement };
  return securityCache.require2fa;
}

const toUser = (u: { id: string; email?: string | null; name?: string | null; role: Role; totpEnabled: boolean }): CurrentUser => ({ id: u.id, email: u.email ?? '', name: u.name ?? u.email ?? '', role: u.role, totpEnabled: u.totpEnabled });

/**
 * The signed-in user, for pages and server actions. Not signed in → /login. Mandatory 2FA not yet set
 * up → pages go to the setup screen and server actions are refused, so it can't be bypassed by
 * calling an action directly. Only the 2FA setup actions pass `allowWithout2fa`.
 */
export async function requireUser(opts: { allowWithout2fa?: boolean } = {}): Promise<CurrentUser> {
  const session = await auth();
  if (!session?.user?.id) redirect('/login');
  const user = toUser(session.user);
  if (!opts.allowWithout2fa && (await needsTwoFactor(user))) {
    if ((await headers()).has('next-action')) throw new TwoFactorRequired();
    redirect('/settings/account?required=2fa');
  }
  return user;
}

/** For server actions: the user with a permission, or throw. Never trust a role sent by the client. */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  assertCan(user.role, permission);
  return user;
}

/** For API routes: the user, or a ready-made 401 / 403 response. */
export async function apiUser(): Promise<{ user: CurrentUser; error?: undefined } | { user?: undefined; error: Response }> {
  const session = await auth();
  if (!session?.user?.id || !session.user.role) return { error: Response.json({ error: 'Sign in first.' }, { status: 401 }) };
  const user = toUser(session.user);
  if (await needsTwoFactor(user)) return { error: Response.json({ error: new TwoFactorRequired().message }, { status: 403 }) };
  return { user };
}
