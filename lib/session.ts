import 'server-only';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { assertCan, type Permission, type Role } from './auth/permissions';

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  totpEnabled: boolean;
}

/** For pages: the signed-in user, or a redirect to /login. */
export async function requireUser(): Promise<CurrentUser> {
  const session = await auth();
  if (!session?.user?.id) redirect('/login');
  const u = session.user;
  return { id: u.id, email: u.email ?? '', name: u.name ?? u.email ?? '', role: u.role, totpEnabled: u.totpEnabled };
}

/** For server actions and API routes: the user, or throw. Never trust a role sent by the client. */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  assertCan(user.role, permission);
  return user;
}
