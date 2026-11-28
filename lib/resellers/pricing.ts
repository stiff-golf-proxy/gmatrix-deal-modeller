import type { CatalogueProduct } from '@/lib/deals/scenario';

/** A reseller price list as the pricing rules need it (brief §9.1, §9.3). */
export interface ResellerPrices {
  priceListId: string;
  name: string;
  /** Discount off list on hardware only (decision 2026-11-28: monthly fees are never discounted). */
  hardwareDiscountPct: number | null;
  items: Map<string, { wholesalePrice: number | null; monthlyServiceFee: number | null; monthlyRentalFee: number | null }>;
}

/**
 * List prices → reseller prices, used to pre-fill lines on reseller deals:
 * - hardware: the item's wholesale price, else list less the hardware discount %, else list;
 * - rental monthly fee: the item's reseller rental rate, else the list monthly fee;
 * - sale / custom monthly service fee: the item's wholesale service fee, else the list platform fee ÷ 12.
 * Pre-fills only — whatever the user types on the deal wins.
 */
export function applyResellerPrices(p: CatalogueProduct, prices: ResellerPrices | null): CatalogueProduct {
  if (!prices) return { ...p, defaultServiceFee: p.defaultPlatformFee / 12 };
  const item = prices.items.get(p.id);
  const disc = prices.hardwareDiscountPct ?? 0;
  return {
    ...p,
    defaultSalePrice: item?.wholesalePrice ?? p.defaultSalePrice * (1 - disc / 100),
    defaultMonthlyFee: item?.monthlyRentalFee ?? p.defaultMonthlyFee,
    defaultServiceFee: item?.monthlyServiceFee ?? p.defaultPlatformFee / 12,
  };
}

/** The price list in force on `at`: latest effectiveFrom on or before it, not yet ended. */
export function priceListInForce<T extends { effectiveFrom: Date; effectiveTo: Date | null }>(lists: T[], at = new Date()): T | null {
  return [...lists].filter((l) => l.effectiveFrom <= at && (!l.effectiveTo || l.effectiveTo >= at)).sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0] ?? null;
}
