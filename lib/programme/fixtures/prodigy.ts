import type { ProgrammeDraft } from '../schema';

/**
 * Prodigy Digital — RAMAC underground cable network programme (MD1L). From the draft Preferred
 * Supplier MOU GMS-PRD-2611-03 and Gary Gasson's covering email of 1 Dec 2026. Prices are Prodigy's
 * Schedule 1 target prices. G-Matrix's unit costs and engineering cost are not in any document yet:
 * they are placeholders (TBC) that the programme pricing addendum GMS-PRD-2611-02 should replace.
 * Gate probabilities are our estimates for the risk-weighted view.
 */
export const PRODIGY: ProgrammeDraft = {
  archetype: 'CO_DEVELOPMENT',
  headline:
    'Shared-investment MOU: G-Matrix funds most of a 90-day engineering effort (MD1L cost-down, tunnel node, in-tunnel network), Prodigy co-funds R250,000 credited back against orders. Hit the target prices and G-Matrix becomes preferred supplier for up to 100,000 access points over five years.',
  sources: ['G-Matrix Systems Preferred Supplier MOU — Prodigy Digital — GMS-PRD-2611-03', 'Email: RAMAC MD1L programme, proposed Preferred Supplier MOU (1 Dec 2026)'],
  horizonMonths: 125,
  windowMonths: 36,
  discountRatePct: 12,
  fundingRatePct: 12,
  fundingBasis: 'PROGRAMME',
  drivers: [{ key: 'access-points', label: 'Access points (programme tier)', unit: 'access points', value: 100_000, status: 'ASSUMED', note: 'Up to 100,000 over the five-year Programme Term, in tranches against a rolling forecast.' }],
  rollout: {
    unitLabel: 'access points',
    phases: [
      { label: 'Pilot (25 access points + tunnel section)', startMonth: 6, endMonth: 6, units: 25 },
      { label: 'First committed call-off', startMonth: 10, endMonth: 15, units: 5_000 },
      { label: 'Programme tranches', startMonth: 16, endMonth: 65, units: 94_975 },
    ],
  },
  streams: [
    {
      key: 'development',
      type: 'PROJECT',
      label: 'Programme development (90 days) — Prodigy development fee',
      group: 'DEVELOPMENT',
      price: 250_000,
      priceStatus: 'CONFIRMED',
      cost: 612_000,
      costStatus: 'TBC',
      costMonths: { startMonth: 1, endMonth: 3 },
      payments: [
        { month: 1, pct: 40 },
        { month: 2, pct: 60 },
      ],
      creditAgainst: ['md1l'],
      note: 'R100,000 on signature, R150,000 on a Go at day 45. Every rand credited against the pilot and production invoices for 24 months. Engineering cost is a placeholder: 900 hours at R680/h.',
    },
    {
      key: 'md1l',
      type: 'UNIT_SALE',
      label: 'RAMAC MD1L programme edition (access-point sensor)',
      group: 'HARDWARE',
      unitCost: 210,
      costStatus: 'TBC',
      unitPrice: 350,
      priceStatus: 'ASSUMED',
      customerTerms: [
        { offset: -1, pct: 50 },
        { offset: 0, pct: 50 },
      ],
      supplierTerms: [{ offset: -2, pct: 100 }],
      note: 'Target price R350 at the 100,000-unit tier. Cost is a placeholder at a 40% margin until the cost-down path is known (day 45).',
    },
    {
      key: 'sigfox',
      type: 'UNIT_RECURRING',
      label: 'Sigfox connectivity — intermediate plan (15 messages a day)',
      group: 'RECURRING',
      unitCost: 150,
      costStatus: 'TBC',
      unitPrice: 250,
      priceStatus: 'ASSUMED',
      period: 'YEAR',
      termMonths: 60,
      note: 'Target R250 per device per year from 25,000 devices, each committed for five years. Cost a placeholder pending the programme-scale operator offer.',
    },
  ],
  gates: [
    { month: 2, label: 'Day-45 gate review: Go', probabilityPct: 75 },
    { month: 3, label: 'Final proposal meets target prices', probabilityPct: 60 },
    { month: 8, label: 'Pilot meets acceptance criteria', probabilityPct: 80 },
  ],
  milestones: [
    { month: 1, label: 'MOU signed, Stage 1 R100k' },
    { month: 4, label: 'Pilot order (50% deposit), framework negotiation' },
    { month: 5, label: 'Framework Supply Agreement — Programme Term starts' },
  ],
  assumptions: [
    { label: 'MD1L programme-edition cost', value: 'R210 placeholder', status: 'TBC', impact: 'HIGH', note: 'The whole case turns on the cost-down. Replace when the day-45 path is known.' },
    { label: 'Sigfox programme cost', value: 'R150 a year placeholder', status: 'TBC', impact: 'HIGH', note: 'Needs a programme-scale offer from the network operator.' },
    { label: 'Engineering cost', value: '900 h at R680/h placeholder', status: 'TBC', impact: 'MEDIUM', note: 'G-Matrix carries most of it; recoverable under clause 12 if Prodigy walks away after a qualifying proposal.' },
    { label: 'Target prices', value: 'MD1L R350 · Sigfox R250/yr', status: 'CONFIRMED', impact: 'HIGH', note: 'Prodigy’s Schedule 1 targets — what our Final Proposal must meet.' },
    { label: 'Programme volume', value: '100,000 over five years', status: 'ASSUMED', impact: 'HIGH', note: 'Only the 5,000 first call-off is committed; annual minimums to be set in the framework agreement.' },
    { label: 'Gate odds', value: '75% · 60% · 80% (36% overall)', status: 'ASSUMED', impact: 'HIGH', note: 'Our estimates for the risk-weighted view.' },
    { label: 'In-tunnel nodes and base stations', value: 'Not priced', status: 'TBC', impact: 'MEDIUM', note: 'Prodigy to confirm target prices within 30 days of signature.' },
  ],
  cases: [
    {
      key: 'no-go',
      label: 'No-go at day 45',
      description: 'Prodigy stops at the gate review: G-Matrix keeps R100k and carries the engineering to date.',
      overrides: [
        { path: 'streams.development.payments', value: [{ month: 1, pct: 100 }] },
        { path: 'streams.development.price', value: 100_000 },
        { path: 'streams.development.cost', value: 306_000 },
        { path: 'streams.development.costMonths', value: { startMonth: 1, endMonth: 2 } },
        { path: 'streams.development.creditAgainst', value: [] },
        { path: 'rollout.phases', value: [] },
        { path: 'horizonMonths', value: 12 },
      ],
    },
    {
      key: 'call-off-only',
      label: 'Pilot and first call-off only (5,025 units)',
      description: 'No further tranches.',
      overrides: [{ path: 'rollout.phases.2.units', value: 0 }],
    },
    { key: 'tier-25k', label: '25,000 access points', description: 'The connectivity tier floor.', overrides: [{ path: 'rollout.phases.2.units', value: 19_975 }] },
    { key: 'cost-miss', label: 'Cost-down misses: MD1L at R280', description: 'Target price held, margin squeezed to 20%.', overrides: [{ path: 'streams.md1l.unitCost', value: 280 }] },
  ],
};
