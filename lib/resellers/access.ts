import type { Prisma } from '@prisma/client';
import { can } from '@/lib/auth/permissions';
import type { CurrentUser } from '@/lib/session';

/** Admin and Management see every reseller; Sales sees the resellers they manage (brief §9.5). */
export function resellerScope(user: Pick<CurrentUser, 'id' | 'role'>): Prisma.ResellerWhereInput {
  return can(user.role, 'resellers.viewAll') ? {} : { accountManagerId: user.id };
}

/** Editing a reseller: Admin, Management, or the reseller's account manager. */
export function canEditReseller(user: Pick<CurrentUser, 'id' | 'role'>, r: { accountManagerId: string | null }): boolean {
  return can(user.role, 'resellers.viewAll') || r.accountManagerId === user.id;
}

export const resellerName = (r: { tradingName: string | null; registeredName: string }) => r.tradingName ?? r.registeredName;

/** Party picker value: "c:<customerId>" or "r:<resellerId>". */
export function parseParty(v: string | null | undefined): { channel: 'DIRECT' | 'RESELLER'; customerId: string | null; resellerId: string | null } | null {
  if (!v) return null;
  const [k, id] = [v.slice(0, 2), v.slice(2)];
  if (!id) return null;
  if (k === 'c:') return { channel: 'DIRECT', customerId: id, resellerId: null };
  if (k === 'r:') return { channel: 'RESELLER', customerId: null, resellerId: id };
  return null;
}
