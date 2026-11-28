import 'server-only';
import { prisma } from '@/lib/db';
import type { CurrentUser } from '@/lib/session';
import { resellerName, resellerScope } from './access';

/** Resellers this user can put a deal through (not terminated), for party pickers. */
export async function resellerOptions(user: CurrentUser) {
  const rs = await prisma.reseller.findMany({ where: { ...resellerScope(user), status: { not: 'TERMINATED' } }, select: { id: true, registeredName: true, tradingName: true }, orderBy: { registeredName: 'asc' } });
  return rs.map((r) => ({ id: r.id, name: resellerName(r) })).sort((a, b) => a.name.localeCompare(b.name));
}
