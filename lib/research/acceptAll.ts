import { Prisma, type PrismaClient } from '@prisma/client';
import { canAcceptSuggestion, FACTOR_ENUM, FACTORS, weightedScore, type FactorKey, type Weights } from './ranking';

/**
 * Accept every pending suggestion that has sourced evidence behind it — the same as pressing Accept
 * on each one: the score is set, the suggestion cleared and its sourced evidence confirmed by `by`.
 * Factors that already have a score, or have no sourced evidence, are left alone.
 */
export async function acceptSourcedSuggestions(db: PrismaClient, by: { id: string | null; name: string }, weights: Weights) {
  const rows = await db.marketCountry.findMany({ where: { suggestions: { not: Prisma.DbNull } }, include: { evidence: { where: { candidateId: null }, select: { factor: true, sourceUrl: true, confirmedAt: true } } } });
  let accepted = 0;
  let skipped = 0;
  let countries = 0;
  const now = new Date();
  for (const c of rows) {
    const suggestions = { ...((c.suggestions as Record<string, { score: number }>) ?? {}) };
    const data: Partial<Record<FactorKey, number>> = {};
    for (const f of FACTORS) {
      const s = suggestions[f];
      if (!s || c[f] !== null) continue;
      if (!canAcceptSuggestion(c.evidence.filter((e) => e.factor === FACTOR_ENUM[f]))) {
        skipped++;
        continue;
      }
      data[f] = Math.round(s.score * 10) / 10;
      delete suggestions[f];
    }
    const factors = Object.keys(data) as FactorKey[];
    if (!factors.length) continue;
    const scores = { severity: c.severity, easeOfEntry: c.easeOfEntry, network: c.network, abilityToPay: c.abilityToPay, ...data };
    await db.$transaction([
      db.marketEvidence.updateMany({ where: { countryId: c.id, factor: { in: factors.map((f) => FACTOR_ENUM[f]) }, candidateId: null, confirmedAt: null, sourceUrl: { not: null } }, data: { confirmedAt: now, confirmedById: by.id, confirmedByName: by.name } }),
      db.marketCountry.update({ where: { id: c.id }, data: { ...data, suggestions, weightedScore: weightedScore(scores, weights) } }),
    ]);
    accepted += factors.length;
    countries++;
  }
  return { accepted, skipped, countries };
}
