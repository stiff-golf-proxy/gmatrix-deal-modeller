import { prisma } from '@/lib/db';
import { resellerName } from '@/lib/resellers/access';
import type { NetworkReseller, ResellerStatus } from './network';

const CLOSED = ['SIGNED', 'LOST', 'LAPSED'] as const;

/** Every reseller with its location and deal counts (current deal versions only). */
export async function loadNetwork(): Promise<NetworkReseller[]> {
  const [rows, deals] = await Promise.all([
    prisma.reseller.findMany({ include: { accountManager: { select: { name: true } } }, orderBy: { registeredName: 'asc' } }),
    prisma.deal.groupBy({ by: ['resellerId', 'stage'], where: { resellerId: { not: null }, isCurrentVersion: true }, _count: { _all: true } }),
  ]);
  const counts = new Map<string, { open: number; won: number }>();
  for (const d of deals) {
    if (!d.resellerId) continue;
    const c = counts.get(d.resellerId) ?? { open: 0, won: 0 };
    if (d.stage === 'SIGNED') c.won += d._count._all;
    else if (!(CLOSED as readonly string[]).includes(d.stage)) c.open += d._count._all;
    counts.set(d.resellerId, c);
  }
  return rows.map((r) => ({
    id: r.id,
    name: resellerName(r),
    status: r.status as ResellerStatus,
    country: r.country,
    region: r.region,
    city: r.city,
    latitude: r.latitude,
    longitude: r.longitude,
    territory: r.territory,
    exclusivity: r.exclusivity,
    accountManager: r.accountManager?.name ?? null,
    openDeals: counts.get(r.id)?.open ?? 0,
    wonDeals: counts.get(r.id)?.won ?? 0,
  }));
}
