import type { ProgrammeDraft } from '../schema';

/**
 * Fidelity ADT (Fidelity Security Group) — RAMAC P1 Ultra in a co-branded Fidelity/ADT enclosure.
 * From the "P1U Enclosure Concepts" deck (Realise Product Design, R Vorster, 8 Nov 2026: four
 * concepts, spark-eroded finish, silicone membrane, side-button pivot detail, PCB layout) and the
 * RAMAC P1 Ultra datasheet (Rev. 05). No volumes, prices or terms have been discussed in any
 * document: the button volume is a placeholder (TBC), prices are the Standard 2026_06 list and costs
 * follow the Pecanwood rule (45% of price). Treat every figure as a starting point, not a quote.
 */
export const FIDELITY: ProgrammeDraft = {
  archetype: 'CHANNEL_SUPPLY',
  headline:
    'RAMAC P1 Ultra smarter location button in a custom Fidelity ADT co-branded enclosure (four concepts from Realise Product Design), sold with an annual Sigfox subscription. Early stage: volumes, pricing and who funds the enclosure tooling are still open.',
  sources: ['P1U Enclosure Concepts (Realise Product Design, 8 Nov 2026)', 'RAMAC P1 Ultra Smarter Location Button datasheet Rev. 05 (Aug 2025)', 'G-Matrix Standard price list 2026_06'],
  horizonMonths: 36,
  windowMonths: 12,
  discountRatePct: 12,
  fundingRatePct: 12,
  fundingBasis: 'PROGRAMME',
  drivers: [{ key: 'buttons', label: 'Buttons (placeholder)', unit: 'buttons', value: 1_000, status: 'TBC', note: 'No volume discussed yet. 1,000 is a placeholder that puts the order on the 1,000+ price tier.' }],
  rollout: {
    unitLabel: 'buttons',
    driver: 'buttons',
    phases: [
      { label: 'Pilot batch in the chosen enclosure', startMonth: 5, endMonth: 5, units: 50 },
      { label: 'Production deliveries', startMonth: 7, endMonth: 12, units: 950 },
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
      unitCost: 653.87,
      costStatus: 'ASSUMED',
      unitPrice: 1_453.05,
      priceStatus: 'ASSUMED',
      customerTerms: [
        { offset: -3, pct: 50 },
        { offset: 0, pct: 50 },
      ],
      supplierTerms: [{ offset: -2, pct: 100 }],
      note: 'Standard price list 2026_06, 1,000+ tier (R1,497.99 at 1–99, R1,423.09 at 10,000+). Channel pricing may apply: Pecanwood was quoted R1,380.40. Cost assumed at 45% of price; the custom enclosure may change it.',
    },
    {
      key: 'sigfox-15',
      type: 'UNIT_RECURRING',
      label: 'Sigfox subscription — Intermediate (15 messages a day)',
      group: 'RECURRING',
      unitCost: 174.27,
      costStatus: 'ASSUMED',
      unitPrice: 387.27,
      priceStatus: 'ASSUMED',
      period: 'YEAR',
      openEnded: true,
      renewalPct: 85,
      note: 'Standard price list 2026_06, up to 5,000 devices. 12-month minimum from activation. Plan mix not discussed; cost at 45% of price.',
    },
  ],
  gates: [
    { month: 2, label: 'Fidelity ADT picks an enclosure concept and agrees pricing', probabilityPct: 60 },
    { month: 5, label: 'Pilot batch accepted', probabilityPct: 70 },
  ],
  milestones: [
    { month: 4, label: 'Enclosure tooling complete' },
    { month: 7, label: 'Production deliveries start (8–16 weeks from order)' },
  ],
  assumptions: [
    { label: 'Volume', value: '1,000 buttons placeholder', status: 'TBC', impact: 'HIGH', note: 'Nothing discussed. Fidelity ADT’s subscriber base could make this far larger.' },
    { label: 'Button price', value: 'R1,453.05 (Standard list, 1,000+ tier)', status: 'ASSUMED', impact: 'HIGH', note: 'Not quoted. Channel or volume pricing likely.' },
    { label: 'Enclosure tooling', value: 'Not quoted', status: 'TBC', impact: 'HIGH', note: 'Four concepts drawn by Realise Product Design. Who funds the tooling, and whether it is recovered in the unit price, is open.' },
    { label: 'Button and Sigfox cost', value: '45% of price', status: 'ASSUMED', impact: 'MEDIUM', note: 'Same rule as Pecanwood until the storeroom cost of the custom-enclosure build is known.' },
    { label: 'Plan mix and renewals', value: 'All on 15 messages, 85% renew', status: 'ASSUMED', impact: 'MEDIUM' },
    { label: 'Platform and integration', value: 'Not priced', status: 'TBC', impact: 'MEDIUM', note: 'The datasheet offers third-party integration and lite white-labelling of the client portal; Fidelity’s control-room integration needs scoping.' },
    { label: 'Gate odds', value: '60% · 70% (42% overall)', status: 'ASSUMED', impact: 'HIGH', note: 'Our estimates for the risk-weighted view.' },
  ],
  cases: [
    { key: 'vol-5k', label: '5,000 buttons', description: 'A larger first order.', overrides: [{ path: 'drivers.buttons.value', value: 5_000 }, { path: 'rollout.phases.1.units', value: 4_950 }] },
    { key: 'channel-price', label: 'Channel price (R1,380.40)', description: 'Fidelity ADT gets the Pecanwood channel price.', overrides: [{ path: 'streams.button.unitPrice', value: 1_380.4 }] },
    { key: 'plan-70', label: 'Plus plan (70 messages)', description: 'Live tracking on every button: R487.16 a year.', overrides: [{ path: 'streams.sigfox-15.unitPrice', value: 487.16 }, { path: 'streams.sigfox-15.unitCost', value: 219.22 }] },
  ],
};
