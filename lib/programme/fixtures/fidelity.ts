import type { ProgrammeDraft } from '../schema';

/**
 * Fidelity ADT (Fidelity Security Group) — RAMAC P1 Ultra in a co-branded Fidelity/ADT enclosure.
 * From the "P1U Enclosure Concepts" deck (Realise Product Design, R Vorster, 8 Nov 2026: four
 * concepts, spark-eroded finish, silicone membrane, side-button pivot detail, PCB layout) and the
 * RAMAC P1 Ultra datasheet (Rev. 05). Fidelity ADT is looking to take 5,000 units a month (Stuart,
 * 7 Dec 2026); how long that runs is not agreed, so the base case is 12 months of supply (60,000).
 * Prices are the Standard 2026_06 list at those volumes and costs follow the Pecanwood rule (45% of
 * price). No quote has gone out yet.
 */
export const FIDELITY: ProgrammeDraft = {
  archetype: 'CHANNEL_SUPPLY',
  headline:
    'RAMAC P1 Ultra smarter location button in a custom Fidelity ADT co-branded enclosure (four concepts from Realise Product Design), at 5,000 units a month, each with an annual Sigfox subscription. Base case: 12 months of supply (60,000 buttons). Pricing, term and who funds the enclosure tooling are still open.',
  sources: ['P1U Enclosure Concepts (Realise Product Design, 8 Nov 2026)', 'RAMAC P1 Ultra Smarter Location Button datasheet Rev. 05 (Aug 2025)', 'G-Matrix Standard price list 2026_06'],
  horizonMonths: 48,
  windowMonths: 12,
  discountRatePct: 12,
  fundingRatePct: 12,
  fundingBasis: 'PROGRAMME',
  drivers: [{ key: 'per-month', label: 'Buttons a month', unit: 'buttons', value: 5_000, status: 'CONFIRMED', note: 'Fidelity ADT is looking to acquire 5,000 units a month. Term not agreed: base case 12 months.' }],
  rollout: {
    unitLabel: 'buttons',
    phases: [
      { label: 'Pilot batch in the chosen enclosure', startMonth: 5, endMonth: 5, units: 200 },
      { label: 'Monthly supply: 5,000 a month for 12 months', startMonth: 7, endMonth: 18, units: 60_000 },
    ],
  },
  streams: [
    {
      key: 'enclosure',
      type: 'PROJECT',
      label: 'Custom Fidelity ADT enclosure: design finalisation and tooling',
      group: 'DEVELOPMENT',
      price: 0,
      priceStatus: 'TBC',
      cost: 0,
      costStatus: 'TBC',
      costMonths: { startMonth: 2, endMonth: 4 },
      note: 'Realise Product Design concepts 1–4 (concept 1: spark-eroded finish, silicone membrane, pivoting side button). Tooling quote and who pays for it are not known yet.',
    },
    {
      key: 'button',
      type: 'UNIT_SALE',
      label: 'RAMAC P1 Ultra button (Fidelity ADT enclosure)',
      group: 'HARDWARE',
      unitCost: 647.13,
      costStatus: 'ASSUMED',
      unitPrice: 1_438.07,
      priceStatus: 'ASSUMED',
      customerTerms: [
        { offset: -3, pct: 50 },
        { offset: 0, pct: 50 },
      ],
      supplierTerms: [{ offset: -2, pct: 100 }],
      note: 'Standard price list 2026_06, 5,000+ tier (each monthly order is 5,000). R1,423.09 if the year is priced as one 60,000 order at 10,000+; Pecanwood got R1,380.40 as a channel partner. Cost assumed at 45% of price; the custom enclosure may change it.',
    },
    {
      key: 'sigfox-15',
      type: 'UNIT_RECURRING',
      label: 'Sigfox subscription — Intermediate (15 messages a day)',
      group: 'RECURRING',
      unitCost: 142.17,
      costStatus: 'ASSUMED',
      unitPrice: 315.94,
      priceStatus: 'ASSUMED',
      period: 'YEAR',
      openEnded: true,
      renewalPct: 85,
      note: 'Standard price list 2026_06, up-to-100,000-device tier (the fleet passes 50,000 in the first year). 12-month minimum from activation. Plan mix not discussed; cost at 45% of price.',
    },
  ],
  gates: [
    { month: 2, label: 'Fidelity ADT picks an enclosure concept and agrees pricing', probabilityPct: 60 },
    { month: 5, label: 'Pilot batch accepted', probabilityPct: 70 },
  ],
  milestones: [
    { month: 4, label: 'Enclosure tooling complete' },
    { month: 7, label: 'Monthly deliveries of 5,000 start (8–16 weeks from order)' },
    { month: 18, label: 'Last of the first 60,000 delivered' },
  ],
  assumptions: [
    { label: 'Monthly volume', value: '5,000 buttons a month', status: 'CONFIRMED', impact: 'HIGH', note: 'What Fidelity ADT is looking to acquire. Not yet a signed commitment.' },
    { label: 'Supply term', value: '12 months (60,000 buttons)', status: 'ASSUMED', impact: 'HIGH', note: 'Not agreed. See the 6- and 24-month cases.' },
    { label: 'Button price', value: 'R1,438.07 (Standard list, 5,000+ tier)', status: 'ASSUMED', impact: 'HIGH', note: 'Not quoted. At this volume Fidelity will expect better: see the 10,000+ and channel-price cases.' },
    { label: 'Supply capacity', value: '5,000 a month from month 7', status: 'TBC', impact: 'HIGH', note: 'Needs the manufacturer and enclosure moulder to confirm they can hold that rate; the P1 Ultra is still “launching soon”.' },
    { label: 'Sigfox price', value: 'R315.94 a year (up to 100,000 devices)', status: 'ASSUMED', impact: 'MEDIUM', note: 'The fleet only reaches that tier part-way through the year.' },
    { label: 'Enclosure tooling', value: 'Not quoted', status: 'TBC', impact: 'HIGH', note: 'Four concepts drawn by Realise Product Design. Who funds the tooling, and whether it is recovered in the unit price, is open.' },
    { label: 'Button and Sigfox cost', value: '45% of price', status: 'ASSUMED', impact: 'MEDIUM', note: 'Same rule as Pecanwood until the storeroom cost of the custom-enclosure build is known.' },
    { label: 'Plan mix and renewals', value: 'All on 15 messages, 85% renew', status: 'ASSUMED', impact: 'MEDIUM' },
    { label: 'Platform and integration', value: 'Not priced', status: 'TBC', impact: 'MEDIUM', note: 'The datasheet offers third-party integration and lite white-labelling of the client portal; Fidelity’s control-room integration needs scoping.' },
    { label: 'Gate odds', value: '60% · 70% (42% overall)', status: 'ASSUMED', impact: 'HIGH', note: 'Our estimates for the risk-weighted view.' },
  ],
  cases: [
    { key: 'six-months', label: '6 months (30,000)', description: 'Fidelity stops after six months of supply.', overrides: [{ path: 'rollout.phases.1.endMonth', value: 12 }, { path: 'rollout.phases.1.units', value: 30_000 }] },
    { key: 'two-years', label: '24 months (120,000)', description: 'Supply runs for two years.', overrides: [{ path: 'rollout.phases.1.endMonth', value: 30 }, { path: 'rollout.phases.1.units', value: 120_000 }] },
    { key: 'tier-10k', label: '10,000+ price (R1,423.09)', description: 'The year priced as one 60,000 order.', overrides: [{ path: 'streams.button.unitPrice', value: 1_423.09 }] },
    { key: 'channel-price', label: 'Channel price (R1,380.40)', description: 'Fidelity ADT gets the Pecanwood channel price.', overrides: [{ path: 'streams.button.unitPrice', value: 1_380.4 }] },
    { key: 'plan-70', label: 'Plus plan (70 messages)', description: 'Live tracking on every button: R372.46 a year at this volume.', overrides: [{ path: 'streams.sigfox-15.unitPrice', value: 372.46 }, { path: 'streams.sigfox-15.unitCost', value: 167.61 }] },
  ],
};
