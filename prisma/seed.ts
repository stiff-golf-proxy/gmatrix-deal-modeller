/**
 * Seed: settings defaults, sample catalogue, customers, a reseller, the mock DraftSmith agreement
 * library with starter selection rules, and two example deals — one Sale, one Rental with a funder.
 * Idempotent: safe to run repeatedly. Creates no users (see scripts/create-admin.ts).
 *
 * All prices are ILLUSTRATIVE placeholders — replace with G Matrix's real catalogue.
 */

import { PrismaClient, type Prisma } from '@prisma/client';
import { runScenario, type ScenarioInput } from '../lib/engine';
import { SETTINGS } from '../lib/settings';
import { MOCK_TEMPLATES } from '../lib/integrations/draftsmith/mock';
import { DEFAULT_FIELD_MAP } from '../lib/agreements/fields';

const prisma = new PrismaClient();

async function main() {
  // Settings defaults (never overwrite an Admin's edits).
  for (const [key, def] of Object.entries(SETTINGS)) {
    await prisma.setting.upsert({ where: { key }, create: { key, value: def.defaults as Prisma.InputJsonValue }, update: {} });
  }

  const products = [
    { sku: 'GM-TRK-PRO', name: 'G Matrix Tracker Pro', description: 'Cable-theft tracking device, GSM + GPS, 5-year battery', aliases: ['Tracker Pro', 'GMT Pro', 'Pro tracker'], unitCost: 1850, defaultSalePrice: 3200, defaultMonthlyFee: 189, defaultPlatformFee: 300 },
    { sku: 'GM-TRK-LITE', name: 'G Matrix Tracker Lite', description: 'Compact tracker for short cable runs', aliases: ['Tracker Lite', 'GMT Lite'], unitCost: 1100, defaultSalePrice: 1950, defaultMonthlyFee: 129, defaultPlatformFee: 300 },
    { sku: 'GM-GATEWAY', name: 'Site Gateway', description: 'Site-level LoRa gateway for dense installations', aliases: ['Gateway', 'LoRa gateway'], unitCost: 6400, defaultSalePrice: 11500, defaultMonthlyFee: 650, defaultPlatformFee: 0 },
    { sku: 'GM-INSTALL', name: 'Installation kit', description: 'Mounting hardware and tamper seals', aliases: ['Install kit', 'Mounting kit'], unitCost: 140, defaultSalePrice: 320, defaultMonthlyFee: 0, defaultPlatformFee: 0 },
  ];
  for (const p of products) await prisma.product.upsert({ where: { sku: p.sku }, create: p, update: {} });
  const pro = await prisma.product.findUniqueOrThrow({ where: { sku: 'GM-TRK-PRO' } });
  const lite = await prisma.product.findUniqueOrThrow({ where: { sku: 'GM-TRK-LITE' } });

  const ensureCustomer = async (data: Prisma.CustomerCreateInput) =>
    (await prisma.customer.findFirst({ where: { companyName: data.companyName } })) ?? prisma.customer.create({ data });
  const acme = await ensureCustomer({ companyName: 'Acme Mining (Pty) Ltd', registrationNo: '2011/004512/07', vatNo: '4120256789', contactPerson: 'Thandi Mokoena', email: 'procurement@acme-mining.example', phone: '+27 11 555 0101', physicalAddress: '12 Shaft Road, Rustenburg, 0299' });
  const metro = await ensureCustomer({ companyName: 'Metro Rail Services', registrationNo: '2005/118230/07', contactPerson: 'Johan Pretorius', email: 'assets@metrorail.example', phone: '+27 21 555 0199', physicalAddress: '1 Station Square, Cape Town, 8001' });

  if (!(await prisma.reseller.findFirst({ where: { registeredName: 'SecureLine Distribution (Pty) Ltd' } }))) {
    await prisma.reseller.create({
      data: {
        registeredName: 'SecureLine Distribution (Pty) Ltd',
        tradingName: 'SecureLine',
        registrationNo: '2016/220114/07',
        region: 'Gauteng',
        status: 'ACTIVE',
        creditTermsDays: 30,
        creditLimit: 750000,
        volumeTargetUnits: 600,
        annuityTargetMrr: 60000,
        contacts: { create: [{ name: 'Priya Naidoo', role: 'Managing Director', email: 'priya@secureline.example', isDirector: true }] },
        priceLists: {
          create: {
            name: 'Standard wholesale 2026',
            hardwareDiscountPct: 20,
            effectiveFrom: new Date('2026-01-01'),
            items: { create: [{ productId: pro.id, wholesalePrice: 2560, monthlyServiceFee: 95, monthlyRentalFee: 150 }] },
          },
        },
      },
    });
  }

  // Agreement library (mock tenant) + starter selection rules (brief §3.1 examples).
  for (const t of MOCK_TEMPLATES) {
    await prisma.agreementTemplate.upsert({
      where: { draftsmithTemplateId: t.id },
      create: { draftsmithTemplateId: t.id, name: t.name, type: t.type, status: t.status, fieldSchema: t.fields as unknown as Prisma.InputJsonValue, lastSyncedAt: new Date() },
      update: {},
    });
    const row = await prisma.agreementTemplate.findUniqueOrThrow({ where: { draftsmithTemplateId: t.id } });
    if (!row.fieldMap || Object.keys(row.fieldMap as object).length === 0) {
      const fieldMap = Object.fromEntries(t.fields.filter((f) => DEFAULT_FIELD_MAP[f.key]).map((f) => [f.key, DEFAULT_FIELD_MAP[f.key]!]));
      await prisma.agreementTemplate.update({ where: { id: row.id }, data: { fieldMap } });
    }
  }
  const tpl = async (dsId: string) => (await prisma.agreementTemplate.findUniqueOrThrow({ where: { draftsmithTemplateId: dsId } })).id;
  const rules: { ruleKey: string; priority: number; description: string; conditions: object[]; templates: string[]; mode?: string }[] = [
    { ruleKey: 'pilot', priority: 10, description: 'When the structure is Pilot, use the Pilot Agreement.', conditions: [{ field: 'structure', op: 'eq', value: 'PILOT' }], templates: ['tpl_pilot'], mode: 'replace' },
    { ruleKey: 'rental-new', priority: 20, description: 'When structure is Rental and the customer has no signed MSA, include the MSA + Rental Order Schedule.', conditions: [{ field: 'structure', op: 'eq', value: 'RENTAL' }, { field: 'hasSignedMsa', op: 'eq', value: false }], templates: ['tpl_msa', 'tpl_order'] },
    { ruleKey: 'rental-repeat', priority: 30, description: 'When structure is Rental and the customer has a signed MSA, include the Rental Order Schedule only.', conditions: [{ field: 'structure', op: 'eq', value: 'RENTAL' }, { field: 'hasSignedMsa', op: 'eq', value: true }], templates: ['tpl_order'] },
    { ruleKey: 'sale', priority: 40, description: 'When structure is Sale, include the Hardware Sale Agreement.', conditions: [{ field: 'structure', op: 'eq', value: 'SALE' }], templates: ['tpl_sale'] },
    { ruleKey: 'reseller', priority: 50, description: 'When the channel is Reseller, include the Reseller Supply Agreement.', conditions: [{ field: 'channel', op: 'eq', value: 'RESELLER' }, { field: 'hasSignedResellerAgreement', op: 'eq', value: false }], templates: ['tpl_reseller'] },
    { ruleKey: 'sla', priority: 60, description: 'When an SLA is quoted, add the SLA.', conditions: [{ field: 'features', op: 'includes', value: 'SLA' }], templates: ['tpl_sla'] },
    { ruleKey: 'popia', priority: 70, description: 'When personal data is processed, add the POPIA addendum.', conditions: [{ field: 'features', op: 'includes', value: 'PERSONAL_DATA' }], templates: ['tpl_popia'] },
  ];
  for (const r of rules) {
    if (await prisma.agreementRule.findFirst({ where: { ruleKey: r.ruleKey, current: true } })) continue;
    await prisma.agreementRule.create({
      data: { ruleKey: r.ruleKey, priority: r.priority, description: r.description, conditions: r.conditions as Prisma.InputJsonValue, templateIds: await Promise.all(r.templates.map(tpl)), mode: r.mode ?? 'include', createdBy: 'seed' },
    });
  }

  if ((await prisma.overheadLine.count()) === 0) {
    await prisma.overheadLine.createMany({
      data: [
        { label: 'Salaries', monthlyAmount: 420000, effectiveFrom: new Date('2026-01-01') },
        { label: 'Office & utilities', monthlyAmount: 48000, effectiveFrom: new Date('2026-01-01') },
        { label: 'Cloud platform & connectivity', monthlyAmount: 36000, effectiveFrom: new Date('2026-01-01') },
        { label: 'Vehicles & travel', monthlyAmount: 31000, effectiveFrom: new Date('2026-01-01') },
      ],
    });
  }
  if ((await prisma.openingAnnuityBook.count()) === 0) {
    // ~2 400 installed units × R300/yr platform fee ÷ 12 — an ESTIMATE until Management confirms it.
    await prisma.openingAnnuityBook.create({ data: { monthlyContribution: 60000, asAt: new Date('2026-11-01'), status: 'ESTIMATE', basisNote: '≈2 400 installed units × R300 per year ÷ 12' } });
  }

  // Example deals need an owner; attach them to the first Admin if one exists.
  const owner = await prisma.user.findFirst({ where: { role: 'ADMIN', active: true }, orderBy: { createdAt: 'asc' } });
  if (!owner) {
    console.info('Seed: no Admin yet — skipping example deals. Run `npm run admin:create`, then seed again.');
    return;
  }

  const discount = SETTINGS.assumptions.defaults.discountRatePct;
  const saleInput: ScenarioInput = {
    type: 'SALE',
    termMonths: 36,
    lines: [{ description: pro.name, quantity: 80, unitCost: 1850, unitSalePrice: 3200 }],
    installationFee: 18000,
    escalationPct: 0,
    platformFeeAnnual: 300,
    additionalCosts: [{ label: 'Installation labour', amount: 150, frequency: 'ONCE_OFF', basis: 'PER_UNIT', classification: 'HARDWARE' }, { label: 'SIM & data', amount: 18, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' }],
    discountRatePct: discount,
    funding: { type: 'OWN_CASH' },
  };
  const rentalInput: ScenarioInput = {
    type: 'RENTAL',
    termMonths: 36,
    lines: [{ description: pro.name, quantity: 120, unitCost: 1850, monthlyFee: 189 }, { description: lite.name, quantity: 40, unitCost: 1100, monthlyFee: 129 }],
    installationFee: 25000,
    escalationPct: 6,
    platformFeeAnnual: 0,
    additionalCosts: [
      { label: 'Installation labour', amount: 150, frequency: 'ONCE_OFF', basis: 'PER_UNIT', classification: 'ANNUITY' },
      { label: 'SIM & data', amount: 18, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' },
      { label: 'Device replacement provision', amount: 6, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' },
    ],
    discountRatePct: discount,
    funding: { type: 'FUNDER', fundedPct: 100, depositPct: 10, annualRatePct: 13.75, termMonths: 36, balloonPct: 0, upfrontFee: 3500 },
  };

  const examples = [
    { reference: 'GM-2026-0001', title: 'Metro Rail — depot trackers (sale)', customerId: metro.id, stage: 'PROPOSED' as const, input: saleInput, scenarioName: 'Sale', productIds: [pro.id] },
    { reference: 'GM-2026-0002', title: 'Acme Mining — 36-month monitored service', customerId: acme.id, stage: 'NEGOTIATION' as const, input: rentalInput, scenarioName: 'Rental 36m · funder', productIds: [pro.id, lite.id] },
  ];
  for (const ex of examples) {
    if (await prisma.deal.findUnique({ where: { reference: ex.reference } })) continue;
    const result = runScenario(ex.input);
    const { months: _m, customerPayments: _c, funderSchedule: _f, ...summary } = result;
    await prisma.deal.create({
      data: {
        reference: ex.reference,
        title: ex.title,
        customerId: ex.customerId,
        ownerId: owner.id,
        stage: ex.stage,
        versionLockedAt: new Date(),
        expectedCloseDate: new Date('2027-01-31'),
        nextAction: 'Follow up on proposal',
        nextActionDue: new Date('2026-12-05'),
        scenarios: {
          create: {
            name: ex.scenarioName,
            type: ex.input.type,
            selected: true,
            termMonths: ex.input.termMonths,
            installationFee: ex.input.installationFee,
            escalationPct: ex.input.escalationPct,
            platformFeeAnnual: ex.input.platformFeeAnnual,
            discountRatePct: ex.input.discountRatePct,
            fundingType: ex.input.funding.type,
            funding: ex.input.funding.type === 'FUNDER' ? (ex.input.funding as unknown as Prisma.InputJsonValue) : undefined,
            results: summary as unknown as Prisma.InputJsonValue,
            lines: {
              create: ex.input.lines.map((l, i) => ({ productId: ex.productIds[i], description: l.description, quantity: l.quantity, unitCost: l.unitCost, unitSalePrice: l.unitSalePrice, monthlyFee: l.monthlyFee, sortOrder: i })),
            },
            additionalCosts: { create: ex.input.additionalCosts },
          },
        },
        stageHistory: { create: { toStage: ex.stage, changedBy: 'seed' } },
      },
    });
  }
  console.info('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
