/**
 * Add the Nova Solis RAMAC BTT2 CellWatch deal (proposal GMS-BTT2-10K-001 REV1, 8 Dec 2026) to the
 * deal portfolio with its three commercial options, costed from the internal BTT2 cost model:
 *   A  Service (lease), 36 months, R 133 per unit per month
 *   B  Service (lease), 60 months, R 99 per unit per month
 *   C  Outright sale at R 3 110 per unit, plus a R 40 monthly service fee (5 years)
 * Create-only: skipped once this BTT2 deal exists. An existing Nova Solis customer is reused.
 * The deal's three-option model (lib/deals/options) is added once, whenever the deal has none:
 *   A  Combined: hardware at cost + 10% (R 2 050), service R 58 a month, 60 months (put forward)
 *   B  Lease: R 59 rental + R 40 service a month, 60 months
 *   C  Sale at R 3 110, then R 40 service a month, 60 months
 *
 *   npx tsx scripts/seed-nova-solis.ts
 */

import { PrismaClient } from '@prisma/client';
import { nextReference, writeScenario } from '../lib/deals/repo';
import { newScenarioDraft, type AdditionalCostDraft, type ScenarioDraft } from '../lib/deals/scenario';
import { newOptionsModel, type OptionsModel } from '../lib/deals/options';

const UNITS = 10_000;
/** Internal cost model (RAMAC_BTT2_Cost_Model_10000_INTERNAL), at R 17.00 to the US dollar. */
const COST = {
  hardware: 1574.74, // BOM, manufacturing, tooling, duty, scrap, procurement variance and contingency
  developmentTotal: 2_889_950, // engineering, prototypes, RF, pre-compliance and Sigfox certification
  serveMonthly: 23.94, // SIM, data, Sigfox, cloud, portal and support, warranty reserve
  capitalRate: 0.06, // on the average outstanding hardware balance
};
const TITLE = 'RAMAC BTT2 CellWatch — 10,000 telecom battery trackers';

const line = (salePrice: number, monthlyFee: number) => ({
  productId: null,
  description: 'RAMAC BTT2 CellWatch unit (antenna set, backup battery, SIM fitted)',
  quantity: UNITS,
  unitCost: COST.hardware,
  unitSalePrice: salePrice,
  monthlyFee,
});

function costs(classification: 'HARDWARE' | 'ANNUITY', termMonths: number, withCapital: boolean): AdditionalCostDraft[] {
  const list: AdditionalCostDraft[] = [
    { label: 'Development, prototypes and certification', amount: COST.developmentTotal, frequency: 'ONCE_OFF', basis: 'PER_DEAL', classification },
    { label: 'Cost to serve: SIM, data, Sigfox, cloud, support, warranty reserve', amount: COST.serveMonthly, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' },
  ];
  if (withCapital) {
    const amount = Math.round(COST.hardware * COST.capitalRate * (termMonths / 12) * 50) / 100; // average balance = half
    list.push({ label: `Cost of capital, 6% on the hardware G Matrix funds (${termMonths} months)`, amount, frequency: 'ONCE_OFF', basis: 'PER_UNIT', classification: 'ANNUITY' });
  }
  return list;
}

/** Combined first; lease and sale at the quoted prices. */
function optionsModel(): OptionsModel {
  const m = newOptionsModel({
    units: UNITS,
    hardwareUnit: COST.hardware,
    developmentTotal: COST.developmentTotal,
    serveMonthly: COST.serveMonthly,
    capitalPct: COST.capitalRate * 100,
    costNote: 'From the internal BTT2 cost model at R17.00/USD. Carrier, Sigfox, enclosure, PCBA and battery prices are budget figures, not quotes. Cost to serve: SIM R10, data R3.50, Sigfox R1.50, cloud and hosting R1.50, support R3.50, warranty reserve R3.94.',
  });
  // At the default 40% margins the lease is R59 + R40 = R99 and the sale R3 110 + R40, as quoted.
  return m;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const existing = await prisma.deal.findFirst({ where: { title: TITLE, isCurrentVersion: true }, select: { id: true, reference: true, optionsModel: true } });
    if (existing) {
      if (existing.optionsModel === null) {
        await prisma.deal.update({ where: { id: existing.id }, data: { optionsModel: optionsModel() as object } });
        console.info(`[nova-solis] Added the three-option model to ${existing.reference}`);
      } else console.info('[nova-solis] BTT2 deal already in the portfolio (left alone)');
      return;
    }
    const owner = await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (!owner) return console.info('[nova-solis] no admin user yet (skipped)');
    const defaults = { discountRatePct: 12, escalationPct: 0, platformFeeAnnual: 0 };

    const options: ScenarioDraft[] = [
      newScenarioDraft('a', 'RENTAL', defaults, {
        termMonths: 36,
        lines: [line(0, 0)],
        subscription: { enabled: true, label: 'Managed service per unit', qty: { mode: 'FIXED' }, quantity: UNITS, monthlyRate: 133 },
        additionalCosts: costs('ANNUITY', 36, true),
      }),
      newScenarioDraft('b', 'RENTAL', defaults, {
        termMonths: 60,
        lines: [line(0, 0)],
        subscription: { enabled: true, label: 'Managed service per unit', qty: { mode: 'FIXED' }, quantity: UNITS, monthlyRate: 99 },
        additionalCosts: costs('ANNUITY', 60, true),
      }),
      newScenarioDraft('c', 'SALE', defaults, {
        termMonths: 60,
        lines: [line(3110, 40)],
        saleServiceFees: true,
        additionalCosts: costs('HARDWARE', 60, false),
      }),
    ].map((d, i) => ({ ...d, autoName: false, name: ['A · Service 36 months', 'B · Service 60 months', 'C · Outright sale + service'][i]! }));

    const deal = await prisma.$transaction(async (tx) => {
      // Nova Solis may already be a customer (earlier deals): add this deal to the same record.
      const customer = (await tx.customer.findFirst({ where: { companyName: { startsWith: 'Nova Solis', mode: 'insensitive' } }, orderBy: { createdAt: 'asc' } })) ?? (await tx.customer.create({ data: { companyName: 'Nova Solis (Pty) Ltd' } }));
      const reference = await nextReference(tx);
      const d = await tx.deal.create({
        data: {
          reference,
          title: TITLE,
          customerId: customer.id,
          ownerId: owner.id,
          stage: 'PROPOSED',
          optionsModel: optionsModel() as object,
          stageHistory: { create: { toStage: 'PROPOSED', changedBy: owner.id } },
          notes:
            'Proposal GMS-BTT2-10K-001 REV1 (8 Dec 2026), valid 30 days. 10,000 committed units. Costs from the internal BTT2 cost model at R17.00/USD; carrier, Sigfox, enclosure, PCBA and battery pack prices are budget figures, not quotes. Fees escalate at CPI on each anniversary (not modelled). Mobilisation payment on signature. First production units about nine months from design freeze.',
        },
      });
      for (const [i, o] of options.entries()) {
        const s = await tx.dealScenario.create({ data: { dealId: d.id, name: o.name, type: o.type, termMonths: o.termMonths, discountRatePct: o.discountRatePct, selected: i === 0, sortOrder: i } });
        await writeScenario(d.id, { ...o, id: s.id }, tx);
      }
      return d;
    });
    await prisma.auditLog.create({ data: { actorLabel: 'seed-nova-solis', action: 'deal.created', entityType: 'Deal', entityId: deal.id, summary: `Added ${deal.reference} — Nova Solis BTT2 CellWatch, 10,000 units, with options A, B and C` } });
    console.info(`[nova-solis] Added ${deal.reference} with options A, B and C`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
