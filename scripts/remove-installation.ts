/**
 * G Matrix does not do installations (owner's instruction, 9 Dec 2026). Removes them from the data:
 *  - the once-off installation fee goes to zero on every scenario of a deal that can still change
 *    (current version, not issued, not locked); results are recomputed through writeScenario;
 *  - the opportunity models drop installation from their assumptions and next actions.
 * Issued versions and signed agreements keep their figures as the record of what was sent; they are
 * listed. Idempotent.
 *
 *   npx tsx --conditions=react-server scripts/remove-installation.ts
 */

import { PrismaClient, type Prisma } from '@prisma/client';
import { LOCKED_STAGES, loadDeal, scenarioToDraft, writeScenario } from '../lib/deals/repo';

/** Exact text in the stored opportunity models, and what replaces it. */
const TEXT: [string, string][] = [
  [
    `{"label":"Gateway installation","value":"Quoted on survey","status":"TBC","impact":"MEDIUM","note":"300 sites. Get a per-site rate before Phase 0 closes."}`,
    `{"label":"Gateway fitting","value":"By the client","status":"CONFIRMED","impact":"LOW","note":"G Matrix does not do installations. The client or its contractor fits the 300 gateways."}`,
  ],
  ['Indoor beacons, installation, integration', 'Indoor beacons and integration'],
  ['quote own-tag development and installation before Phase 0;', 'quote own-tag development before Phase 0;'],
  ['From pilot installation. Cost', 'From the pilot. Cost'],
];

async function main() {
  const prisma = new PrismaClient();
  try {
    const open = await prisma.deal.findMany({
      where: { isCurrentVersion: true, versionLockedAt: null, stage: { notIn: [...LOCKED_STAGES] }, scenarios: { some: { installationFee: { gt: 0 } } } },
      select: { id: true, reference: true },
    });
    for (const d of open) {
      const full = await loadDeal(d.id);
      if (!full) continue;
      await prisma.$transaction(async (tx) => {
        for (const s of full.scenarios) {
          const draft = scenarioToDraft(s);
          if (draft.installationFee > 0) await writeScenario(d.id, { ...draft, installationFee: 0 }, tx);
        }
      });
      await prisma.auditLog.create({ data: { actorLabel: 'remove-installation', action: 'deal.installation_removed', entityType: 'Deal', entityId: d.id, summary: `Removed the installation fee from ${d.reference}: G Matrix does not do installations` } });
      console.info(`[installation] fee removed from ${d.reference}`);
    }
    if (!open.length) console.info('[installation] no open deal carries an installation fee');
    const kept = await prisma.deal.findMany({ where: { isCurrentVersion: true, scenarios: { some: { installationFee: { gt: 0 } } } }, select: { reference: true, stage: true } });
    if (kept.length) console.info(`[installation] left as issued (record of what was sent): ${kept.map((k) => `${k.reference} (${k.stage.toLowerCase()})`).join(', ')}`);

    const programmes = await prisma.deal.findMany({ select: { id: true, reference: true, programme: true } });
    for (const p of programmes) {
      if (p.programme === null) continue;
      const before = JSON.stringify(p.programme);
      const after = TEXT.reduce((s, [a, b]) => s.split(a).join(b), before);
      if (after === before) continue;
      await prisma.deal.update({ where: { id: p.id }, data: { programme: JSON.parse(after) as Prisma.InputJsonValue } });
      await prisma.auditLog.create({ data: { actorLabel: 'remove-installation', action: 'deal.installation_removed', entityType: 'Deal', entityId: p.id, summary: `Removed installation from the opportunity model of ${p.reference}` } });
      console.info(`[installation] removed from the opportunity model of ${p.reference}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
