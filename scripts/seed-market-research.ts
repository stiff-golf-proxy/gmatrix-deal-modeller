/**
 * Publish the desk research in lib/research/desk-research.json to Strategy → Markets: suggested
 * scores with sourced evidence, and the Sigfox / LoRaWAN coverage check, recorded as research runs.
 * Scores stay suggestions — a person accepts them (one by one, or "Accept all suggestions").
 *
 * Safe to repeat: a country is skipped once it has any scores, suggestions or earlier desk research,
 * and coverage is only written where it has never been checked.
 *
 *   npx tsx scripts/seed-market-research.ts
 *
 * On Railway it runs with SEED_STRATEGY=true after migrations.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient, type Prisma } from '@prisma/client';
import { deskFile, DESK_RESEARCH_BY } from '../lib/research/deskResearch';
import { FACTOR_FROM_ENUM } from '../lib/research/ranking';

async function main() {
  const prisma = new PrismaClient();
  const file = deskFile.parse(JSON.parse(readFileSync(path.join(process.cwd(), 'lib/research/desk-research.json'), 'utf8')));
  let scored = 0;
  let covered = 0;
  for (const d of file.countries) {
    const country = await prisma.marketCountry.upsert({ where: { countryCode: d.countryCode }, create: { countryCode: d.countryCode }, update: {} });
    const done = await prisma.researchRun.findFirst({ where: { countryId: country.id, startedBy: DESK_RESEARCH_BY }, select: { id: true } });
    if (done) continue;
    const now = new Date();
    const untouched = country.severity === null && country.easeOfEntry === null && country.network === null && country.abilityToPay === null && !country.suggestions;
    if (untouched) {
      const run = await prisma.researchRun.create({
        data: { type: 'COUNTRY_SCORES', countryId: country.id, startedBy: DESK_RESEARCH_BY, status: 'SUCCEEDED', model: 'desk research', progress: 'Done', finishedAt: now, outcome: '' },
      });
      const rows = d.factors.flatMap((f) =>
        f.evidence.map((e) => ({ countryId: country.id, factor: f.factor, claim: e.claim, value: e.value ?? null, unit: e.unit ?? null, sourceUrl: e.sourceUrl, sourceTitle: e.sourceTitle ?? null, runId: run.id })),
      );
      const suggestions: Prisma.JsonObject = {};
      for (const f of d.factors) suggestions[FACTOR_FROM_ENUM[f.factor]!] = { score: Math.round(f.suggestedScore * 10) / 10, reasoning: f.reasoning, runId: run.id, at: now.toISOString() };
      const unsourced = rows.filter((r) => !r.sourceUrl).length;
      await prisma.$transaction([
        prisma.marketEvidence.createMany({ data: rows }),
        prisma.marketCountry.update({ where: { id: country.id }, data: { suggestions } }),
        prisma.researchRun.update({ where: { id: run.id }, data: { outcome: `Suggested scores for 4 factors, with ${rows.length} evidence items${unsourced ? ` (${unsourced} unsourced)` : ''}. Review and accept them on the country page.` } }),
      ]);
      scored++;
    }
    if (!country.coverageCheckedAt) {
      const { sigfox, lorawan } = d.coverage;
      const run = await prisma.researchRun.create({
        data: { type: 'COVERAGE_CHECK', countryId: country.id, startedBy: DESK_RESEARCH_BY, status: 'SUCCEEDED', model: 'desk research', progress: 'Done', finishedAt: now, outcome: `Coverage checked: Sigfox ${sigfox.status.toLowerCase()}${sigfox.operator ? ` (${sigfox.operator})` : ''}, LoRaWAN ${lorawan.status.toLowerCase()}${lorawan.band ? ` (${lorawan.band})` : ''}.` },
      });
      const rows = [...sigfox.evidence, ...lorawan.evidence].map((e) => ({ countryId: country.id, factor: 'COVERAGE' as const, claim: e.claim, value: e.value ?? null, unit: e.unit ?? null, sourceUrl: e.sourceUrl, sourceTitle: e.sourceTitle ?? null, runId: run.id }));
      await prisma.$transaction([
        prisma.marketEvidence.createMany({ data: rows }),
        prisma.marketCountry.update({ where: { id: country.id }, data: { sigfoxStatus: sigfox.status, sigfoxOperator: sigfox.operator, lorawanStatus: lorawan.status, lorawanBand: lorawan.band, coverageCheckedAt: now } }),
      ]);
      covered++;
    }
  }
  if (scored || covered) {
    await prisma.auditLog.create({ data: { actorLabel: 'seed-market-research', action: 'research.desk_research_published', entityType: 'MarketCountry', summary: `Desk research: suggested scores for ${scored} countries, coverage for ${covered}` } });
    console.info(`[seed-market-research] Suggested scores for ${scored} countries, coverage for ${covered}`);
  } else console.info('[seed-market-research] already published (left alone)');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
