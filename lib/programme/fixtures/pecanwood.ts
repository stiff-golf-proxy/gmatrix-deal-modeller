import type { ProgrammeDraft } from '../schema';

/**
 * Bidvest Protea Coin — RAMAC P1 Ultra estate safety service for Pecanwood Estate. From proposal
 * "RAMAC P1 Ultra estate safety service for Pecanwood Estate" (17 Nov 2026, valid to 17 Dec 2026) and
 * the interactive mock-ups. No internal cost sheet exists: costs follow the rules used on aMadlozi
 * (hardware and Sigfox at 45% of the channel price, hosting at 55% GP) and are marked ASSUMED.
 * Three-year view; base case all buttons on the 15-message plan, 85% renew each year.
 */
export const PECANWOOD: ProgrammeDraft = {
  archetype: 'CHANNEL_SUPPLY',
  headline:
    '2,000 RAMAC P1 Ultra panic buttons for Pecanwood Estate through Bidvest Protea Coin, each with a 12-month Sigfox subscription, plus the estate control-room platform at R6,500 a month. Portal and resident app development included at 2,000 buttons.',
  sources: ['Pecanwood P1U Proposal (Bidvest Protea Coin, 17 Nov 2026)', 'P1U Pecanwood mock-ups (control room, resident app)'],
  horizonMonths: 36,
  windowMonths: 12,
  discountRatePct: 12,
  fundingRatePct: 12,
  fundingBasis: 'PROGRAMME',
  drivers: [{ key: 'buttons', label: 'Buttons (minimum order)', unit: 'buttons', value: 2_000, status: 'CONFIRMED', note: 'Development is included only with a firm order of 2,000 or more.' }],
  rollout: {
    unitLabel: 'buttons',
    driver: 'buttons',
    phases: [{ label: 'Residents activate by QR code', startMonth: 4, endMonth: 9, pct: 100 }],
  },
  streams: [
    {
      key: 'development',
      type: 'PROJECT',
      label: 'Estate control-room portal and resident app (included at 2,000 buttons)',
      group: 'DEVELOPMENT',
      price: 0,
      priceStatus: 'CONFIRMED',
      cost: 476_000,
      costStatus: 'ASSUMED',
      costMonths: { startMonth: 1, endMonth: 6 },
      note: 'About six months of work. Cost assumed at 700 hours at the loaded R680/h — similar scope to the aMadlozi portal, app and alerts work package. G-Matrix keeps the IP.',
    },
    {
      key: 'button',
      type: 'UNIT_SALE',
      label: 'RAMAC P1 Ultra button',
      group: 'HARDWARE',
      qty: { basis: 'DRIVER', driver: 'buttons', per: 1, timing: { startMonth: 4, endMonth: 4 } },
      unitCost: 621.18,
      costStatus: 'ASSUMED',
      unitPrice: 1_380.4,
      priceStatus: 'CONFIRMED',
      customerTerms: [
        { offset: -3, pct: 50 },
        { offset: 0, pct: 50 },
      ],
      supplierTerms: [{ offset: -2, pct: 100 }],
      note: 'Channel Partner Pricelist 2026_06, 1,000+ tier. Cost assumed at 45% of the channel price. 50% deposit with order, balance before delivery (8–16 weeks).',
    },
    {
      key: 'sigfox-15',
      type: 'UNIT_RECURRING',
      label: 'Sigfox subscription — 15 messages a day',
      group: 'RECURRING',
      sharePct: 100,
      unitCost: 165.56,
      costStatus: 'ASSUMED',
      unitPrice: 367.91,
      priceStatus: 'CONFIRMED',
      period: 'YEAR',
      openEnded: true,
      renewalPct: 85,
      note: 'Starts when the resident activates the button. Renewals invoiced to Bidvest Protea Coin per button. Cost at 45% of list.',
    },
    {
      key: 'sigfox-70',
      type: 'UNIT_RECURRING',
      label: 'Sigfox subscription — 70 messages a day (live tracking)',
      group: 'RECURRING',
      sharePct: 0,
      unitCost: 208.26,
      costStatus: 'ASSUMED',
      unitPrice: 462.8,
      priceStatus: 'CONFIRMED',
      period: 'YEAR',
      openEnded: true,
      renewalPct: 85,
    },
    {
      key: 'platform',
      type: 'FIXED_RECURRING',
      label: 'Pecanwood control-room platform',
      group: 'FIXED',
      monthlyPrice: 6_500,
      priceStatus: 'CONFIRMED',
      monthlyCost: 2_925,
      costStatus: 'ASSUMED',
      startMonth: 4,
      months: 33,
      note: 'Monthly in advance, minimum 12 months from go-live; assumed to run for the three-year view.',
    },
  ],
  gates: [{ month: 1, label: 'Purchase order + 50% deposit' }],
  milestones: [
    { month: 4, label: 'Buttons delivered, platform live' },
    { month: 16, label: 'First renewals' },
  ],
  assumptions: [
    { label: 'P1 Ultra cost', value: 'R621.18 (45% of channel price)', status: 'ASSUMED', impact: 'HIGH', note: 'No internal cost sheet. Replace with the storeroom cost.' },
    { label: 'Sigfox cost', value: '45% of list', status: 'ASSUMED', impact: 'MEDIUM' },
    { label: 'Development cost', value: '700 h at R680/h = R476,000', status: 'ASSUMED', impact: 'HIGH', note: 'Given away free at 2,000 buttons. The proposal says about six months of work.' },
    { label: 'Renewal rate', value: '85% a year', status: 'ASSUMED', impact: 'HIGH', note: 'Renewals carry the long-term value; nothing commits residents beyond 12 months unless the 3-year option is taken.' },
    { label: 'Plan mix', value: 'All on 15 messages', status: 'ASSUMED', impact: 'LOW', note: 'Bidvest Protea Coin to confirm the expected mix.' },
    { label: 'Activation pace', value: 'Months 4–9', status: 'ASSUMED', impact: 'LOW', note: 'Subscriptions start on activation; unactivated buttons start at 12 months after delivery.' },
    { label: 'Indoor beacons, installation, integration', value: 'Excluded', status: 'TBC', impact: 'LOW', note: 'RAMAC DOT beacons quoted after a site visit.' },
  ],
  cases: [
    {
      key: 'plan-70',
      label: 'All buttons on 70 messages',
      description: 'Live tracking on every button.',
      overrides: [
        { path: 'streams.sigfox-15.sharePct', value: 0 },
        { path: 'streams.sigfox-70.sharePct', value: 100 },
      ],
    },
    {
      key: 'mix',
      label: 'Half and half',
      description: 'A mixed estate.',
      overrides: [
        { path: 'streams.sigfox-15.sharePct', value: 50 },
        { path: 'streams.sigfox-70.sharePct', value: 50 },
      ],
    },
    {
      key: 'three-year',
      label: '3-year contract (every button renews)',
      description: 'Auto-renewal for the term, as in the 3-year option. SLA and spare-pool costs not yet priced.',
      overrides: [
        { path: 'streams.sigfox-15.renewalPct', value: 100 },
        { path: 'streams.sigfox-70.renewalPct', value: 100 },
      ],
    },
    {
      key: 'low-renewal',
      label: 'Weak renewals (60%)',
      description: 'Residents drop off after year one.',
      overrides: [
        { path: 'streams.sigfox-15.renewalPct', value: 60 },
        { path: 'streams.sigfox-70.renewalPct', value: 60 },
      ],
    },
  ],
};
