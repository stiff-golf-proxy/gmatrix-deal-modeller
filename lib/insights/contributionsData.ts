import 'server-only';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { countryName } from '@/lib/geo/countries';
import type { CurrentUser } from '@/lib/session';
import { loadSegments } from '@/lib/strategy/loadSegments';
import { parseAllocation, segmentTree } from '@/lib/strategy/segments';
import { productShares, streamShares, type ContributionDeal } from './contributions';
import { loadInsights, OPEN_STAGES } from './data';

/** Open deals the user can see, ready for the contribution views, plus the pillars and country names. */
export async function loadContributionData(user: CurrentUser) {
  const scope = can(user.role, 'deals.viewAll') ? {} : { ownerId: user.id };
  const [open, products, segments] = await Promise.all([loadInsights({ ...scope, stage: { in: OPEN_STAGES } }), prisma.product.findMany({ select: { id: true, name: true } }), loadSegments()]);
  const productName = new Map(products.map((p) => [p.id, p.name]));
  const deals: ContributionDeal[] = open.map((i) => ({
    id: i.deal.id,
    reference: i.deal.reference,
    title: i.deal.title,
    tcv: i.tcv,
    weighted: i.tcv * i.probability,
    channelKey: i.channelKey,
    channelLabel: i.channelLabel,
    allocation: parseAllocation(i.deal.allocation),
    products: i.result && i.draft ? productShares(i.draft.lines.map((l) => ({ ...l, productName: l.productId ? (productName.get(l.productId) ?? null) : null })), i.draft.termMonths) : i.programme ? streamShares(i.programme.streams) : [],
  }));
  const codes = new Set(deals.flatMap((d) => (d.allocation?.scope === 'INTERNATIONAL' ? d.allocation.lines.map((l) => l.key) : [])));
  return { deals, pillars: segmentTree(segments, true), countries: Object.fromEntries([...codes].map((c) => [c, countryName(c)])) };
}

export type ContributionData = Awaited<ReturnType<typeof loadContributionData>>;
