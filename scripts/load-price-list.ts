/**
 * Add the price list's products to the catalogue. Create-only: a SKU that is already in the
 * catalogue is left exactly as it is, so prices and costs edited in the app are never overwritten.
 *
 *   npx tsx scripts/load-price-list.ts
 *
 * On Railway, LOAD_PRICE_LIST=true runs it after migrations on each deploy (safe to leave on).
 */

import { PrismaClient } from '@prisma/client';
import { priceListProducts } from '../lib/pricing/catalogue';
import { STANDARD_2026_06 } from '../lib/pricing/pricelist';

async function main() {
  const prisma = new PrismaClient();
  const rows = priceListProducts(STANDARD_2026_06);
  const existing = new Set((await prisma.product.findMany({ where: { sku: { in: rows.map((r) => r.sku) } }, select: { sku: true } })).map((p) => p.sku));
  const fresh = rows.filter((r) => !existing.has(r.sku));
  if (fresh.length) await prisma.product.createMany({ data: fresh });
  if (fresh.length)
    await prisma.auditLog.create({ data: { actorLabel: 'load-price-list', action: 'catalogue.loaded', entityType: 'Product', entityId: STANDARD_2026_06.id, summary: `Added ${fresh.length} products from the ${STANDARD_2026_06.tier} price list ${STANDARD_2026_06.version}` } });
  console.info(`[price list] added ${fresh.length} products, ${existing.size} already in the catalogue (left alone)`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('[price list] failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
