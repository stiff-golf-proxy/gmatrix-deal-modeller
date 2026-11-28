import 'server-only';
import type { Product } from '@prisma/client';
import { prisma } from '@/lib/db';
import { applyResellerPrices, priceListInForce, type ResellerPrices } from '@/lib/resellers/pricing';
import type { CatalogueProduct } from './scenario';

export const toCatalogueProduct = (p: Product): CatalogueProduct => ({ id: p.id, name: p.name, sku: p.sku, unitCost: Number(p.unitCost), defaultSalePrice: Number(p.defaultSalePrice), defaultMonthlyFee: Number(p.defaultMonthlyFee), defaultPlatformFee: Number(p.defaultPlatformFee) });

/** The reseller's price list in force today, ready for `applyResellerPrices`. */
export async function resellerPrices(resellerId: string, at = new Date()): Promise<ResellerPrices | null> {
  const lists = await prisma.resellerPriceList.findMany({ where: { resellerId }, include: { items: true } });
  const pl = priceListInForce(lists, at);
  if (!pl) return null;
  const num = (d: { toString(): string } | null) => (d === null ? null : Number(d));
  return { priceListId: pl.id, name: pl.name, hardwareDiscountPct: pl.hardwareDiscountPct, items: new Map(pl.items.map((i) => [i.productId, { wholesalePrice: num(i.wholesalePrice), monthlyServiceFee: num(i.monthlyServiceFee), monthlyRentalFee: num(i.monthlyRentalFee) }])) };
}

/**
 * Catalogue for pre-filling deal lines. On a reseller deal, prices come from the reseller's price
 * list (brief §9.3) — and every product carries a service fee, which marks the catalogue as reseller.
 */
export async function loadCatalogue(opts: { resellerId?: string | null; productIds?: string[]; activeOnly?: boolean } = {}) {
  const [products, prices] = await Promise.all([
    prisma.product.findMany({ where: { ...(opts.productIds ? { id: { in: opts.productIds } } : {}), ...(opts.activeOnly ? { active: true } : {}) }, orderBy: { name: 'asc' } }),
    opts.resellerId ? resellerPrices(opts.resellerId) : Promise.resolve(null),
  ]);
  const base = products.map(toCatalogueProduct);
  return { catalogue: opts.resellerId ? base.map((p) => applyResellerPrices(p, prices)) : base, priceList: prices ? { id: prices.priceListId, name: prices.name } : null };
}

/** New scenarios on a reseller deal bill monthly service fees on a sale, so no yearly platform fee by default. */
export const channelScenarioDefaults = (channel: 'DIRECT' | 'RESELLER') => (channel === 'RESELLER' ? { saleServiceFees: true, platformFeeAnnual: 0 } : {});
