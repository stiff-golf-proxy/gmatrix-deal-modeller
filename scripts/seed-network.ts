/**
 * Add the starting resellers for the Strategy → Reseller network map (lib/strategy/networkSeed.ts).
 * Create-only and safe to repeat: existing resellers keep their details; a missing location is filled.
 *
 *   npx tsx scripts/seed-network.ts
 *
 * On Railway it runs with SEED_STRATEGY=true after migrations.
 */

import { PrismaClient } from '@prisma/client';
import { STARTING_RESELLERS } from '../lib/strategy/networkSeed';

async function main() {
  const prisma = new PrismaClient();
  for (const { replaces, ...r } of STARTING_RESELLERS) {
    const existing = await prisma.reseller.findFirst({
      where: { OR: [{ registeredName: { equals: r.registeredName, mode: 'insensitive' } }, { tradingName: { equals: r.registeredName, mode: 'insensitive' } }] },
    });
    if (!existing) {
      const created = await prisma.reseller.create({ data: r });
      await prisma.auditLog.create({ data: { actorLabel: 'seed-network', action: 'reseller.created', entityType: 'Reseller', entityId: created.id, summary: `Added ${r.registeredName} (${r.region}, ${r.country}) to the reseller network` } });
      console.info(`[seed-network] Added ${r.registeredName}`);
    } else if (!existing.country) {
      await prisma.reseller.update({ where: { id: existing.id }, data: { country: r.country, region: existing.region ?? r.region, city: existing.city ?? r.city, latitude: r.latitude, longitude: r.longitude } });
      await prisma.auditLog.create({ data: { actorLabel: 'seed-network', action: 'reseller.located', entityType: 'Reseller', entityId: existing.id, summary: `Placed ${r.registeredName} on the network map (${r.region}, ${r.country})` } });
      console.info(`[seed-network] Placed ${r.registeredName} on the map`);
    } else if (!existing.city && existing.latitude === replaces.latitude && existing.longitude === replaces.longitude) {
      await prisma.reseller.update({ where: { id: existing.id }, data: { city: r.city, latitude: r.latitude, longitude: r.longitude } });
      await prisma.auditLog.create({ data: { actorLabel: 'seed-network', action: 'reseller.located', entityType: 'Reseller', entityId: existing.id, summary: `Moved ${r.registeredName}'s map pin from the centre of ${r.region} to ${r.city}` } });
      console.info(`[seed-network] Moved ${r.registeredName} to ${r.city}`);
    }
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
