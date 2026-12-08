/**
 * One-time: accept the desk research's sourced suggestions on Strategy → Markets, on the owner's
 * instruction (8 Dec 2026), exactly as the "Accept all suggestions" button does. Runs once: after it
 * has run (audit action research.desk_research_accepted) it never runs again, so later suggestions
 * are left for a person to accept in the app.
 *
 *   npx tsx scripts/accept-market-research.ts
 */

import { PrismaClient } from '@prisma/client';
import { acceptSourcedSuggestions } from '../lib/research/acceptAll';
import { DEFAULT_WEIGHTS, validateWeights, type Weights } from '../lib/research/ranking';

const ACTION = 'research.desk_research_accepted';

async function main() {
  const prisma = new PrismaClient();
  if (await prisma.auditLog.findFirst({ where: { action: ACTION }, select: { id: true } })) {
    console.info('[accept-market-research] already accepted once (left alone)');
    return prisma.$disconnect();
  }
  const owner = await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true } });
  const saved = (await prisma.setting.findUnique({ where: { key: 'research' } }))?.value as { weights?: Weights } | undefined;
  const weights = saved?.weights && !validateWeights(saved.weights) ? saved.weights : DEFAULT_WEIGHTS;
  const by = { id: owner?.id ?? null, name: `${owner?.name ?? 'Admin'} (accepted at deploy on their instruction)` };
  const r = await acceptSourcedSuggestions(prisma, by, weights);
  await prisma.auditLog.create({
    data: { actorId: owner?.id ?? null, actorLabel: 'accept-market-research (on the owner’s instruction)', action: ACTION, entityType: 'MarketCountry', summary: `Accepted ${r.accepted} suggested scores across ${r.countries} countries${r.skipped ? ` (${r.skipped} without sourced evidence left for review)` : ''}` },
  });
  console.info(`[accept-market-research] Accepted ${r.accepted} scores across ${r.countries} countries, ${r.skipped} left for review`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
