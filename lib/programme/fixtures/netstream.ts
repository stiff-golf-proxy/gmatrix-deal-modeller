import type { Override } from '../schema';
import type { ProgrammeDraft } from '../schema';

/**
 * Netstream Integrated Solutions — RAMAC HOP smart cylinder tracking. From proposal GMS-2026-NIS-003
 * (4 Dec 2026), the internal cost and margin sheet GMS-2026-INT-003 (own-tag basis) and the HOP
 * cost and margin workbook. Base case: band 3 — 60,000 cylinders at 40% GM, capital route.
 */

const MARGIN_PRICED = ['tag', 'repeater-lv', 'repeater-hv', 'relay', 'mobile-relay', 'commissioning-tags', 'commissioning-infra', 'platform-tags', 'platform-infra', 'backhaul', 'mobile-cellular'];
const band = (cylinders: number, marginPct: number): Override[] => [{ path: 'drivers.cylinders.value', value: cylinders }, ...MARGIN_PRICED.map((k) => ({ path: `streams.${k}.marginPct`, value: marginPct }))];

/** Infrastructure goes in ahead of and alongside the tags: plants and garages from the pilot to month 15. */
const INFRA = { startMonth: 3, endMonth: 15 };

export const NETSTREAM: ProgrammeDraft = {
  archetype: 'FLEET_PROGRAMME',
  headline:
    'A Bluetooth tag on every cylinder, gateway zones at 300 garages, 150 vehicles and 3 filling plants, one portal. Capital R16.6m + R5.7m a year platform, or a R16.50 per cylinder per month subscription funded by G-Matrix.',
  sources: ['Cylinder Tracking - RAMAC HOP Ecosystem (proposal GMS-2026-NIS-003)', 'INTERNAL - Cost and Margin - Cylinder Tracking (GMS-2026-INT-003)', 'HOP Cylinder Tracking - Cost and Margin Model (workbook)'],
  horizonMonths: 60,
  windowMonths: 36,
  discountRatePct: 12,
  fundingRatePct: 12,
  fundingBasis: 'PROGRAMME',
  fxRate: 18,
  landedFactor: 1.11,
  roundTo: 5,
  escalationPct: 0,
  drivers: [
    { key: 'cylinders', label: 'Cylinders in the fleet', unit: 'cylinders', value: 60_000, status: 'ASSUMED', note: 'Programme range 20,000–60,000. Netstream to confirm the count by gas type.' },
    { key: 'garages', label: 'Garages / retail outlets', unit: 'sites', value: 300, status: 'ASSUMED', note: 'Planning model; Phase 0 survey replaces it.' },
    { key: 'vehicles', label: 'Delivery vehicles', unit: 'vehicles', value: 150, status: 'ASSUMED' },
    { key: 'plants', label: 'Filling plants', unit: 'plants', value: 3, status: 'ASSUMED' },
  ],
  rollout: {
    unitLabel: 'cylinders',
    driver: 'cylinders',
    phases: [
      { label: 'Pilot (2,000 cylinders, 1 plant)', startMonth: 4, endMonth: 5, pct: 3.3334 },
      { label: 'National rollout, year 1', startMonth: 6, endMonth: 12, pct: 46.6666 },
      { label: 'National rollout, year 2', startMonth: 13, endMonth: 18, pct: 50 },
    ],
  },
  streams: [
    {
      key: 'tag',
      type: 'UNIT_SALE',
      label: 'RAMAC HOP Tag',
      group: 'HARDWARE',
      costUsd: 4.8,
      landed: true,
      costStatus: 'CONFIRMED',
      marginPct: 40,
      priceStatus: 'CONFIRMED',
      customerTerms: [
        { offset: -1, pct: 50 },
        { offset: 1, pct: 50 },
      ],
      supplierTerms: [{ offset: -2, pct: 100 }],
      note: '$4.80 manufacturer direct (MokoSmart H8 quote, 14 Nov 2025). 90% of units, 87% of hardware cost.',
    },
    { key: 'repeater-lv', type: 'UNIT_SALE', label: 'HOP Repeater — Low Volume (2 per garage)', group: 'HARDWARE', qty: { basis: 'DRIVER', driver: 'garages', per: 2, timing: INFRA }, costUsd: 11.94, landed: true, marginPct: 40, customerTerms: [{ offset: -1, pct: 50 }, { offset: 1, pct: 50 }], supplierTerms: [{ offset: -2, pct: 100 }] },
    { key: 'repeater-hv', type: 'UNIT_SALE', label: 'HOP Repeater — High Volume (40 per plant)', group: 'HARDWARE', qty: { basis: 'DRIVER', driver: 'plants', per: 40, timing: INFRA }, costUsd: 24.96, landed: true, marginPct: 40, customerTerms: [{ offset: -1, pct: 50 }, { offset: 1, pct: 50 }], supplierTerms: [{ offset: -2, pct: 100 }] },
    {
      key: 'relay',
      type: 'UNIT_SALE',
      label: 'HOP Relay (1 per garage + 4 per plant)',
      group: 'HARDWARE',
      qty: { basis: 'FIXED', fixed: 312, per: 1, timing: INFRA },
      costUsd: 85,
      landed: true,
      marginPct: 40,
      customerTerms: [{ offset: -1, pct: 50 }, { offset: 1, pct: 50 }],
      supplierTerms: [{ offset: -2, pct: 100 }],
    },
    { key: 'mobile-relay', type: 'UNIT_SALE', label: 'HOP Mobile Relay (1 per vehicle)', group: 'HARDWARE', qty: { basis: 'DRIVER', driver: 'vehicles', per: 1, timing: INFRA }, costUsd: 52, landed: true, marginPct: 40, customerTerms: [{ offset: -1, pct: 50 }, { offset: 1, pct: 50 }], supplierTerms: [{ offset: -2, pct: 100 }] },
    { key: 'commissioning-tags', type: 'UNIT_SALE', label: 'Commissioning and activation — tags', group: 'HARDWARE', costUsd: 3, marginPct: 40, customerTerms: [{ offset: 1, pct: 100 }], note: '$1.50 on receipt + $1.50 on provisioning. Fitting the tags is Netstream’s labour.' },
    { key: 'commissioning-infra', type: 'UNIT_SALE', label: 'Commissioning and activation — gateways', group: 'HARDWARE', qty: { basis: 'FIXED', fixed: 1_182, per: 1, timing: INFRA }, costUsd: 3, marginPct: 40, customerTerms: [{ offset: 1, pct: 100 }] },
    { key: 'platform-tags', type: 'UNIT_RECURRING', label: 'Platform network service — tags', group: 'RECURRING', costUsd: 3, marginPct: 40, period: 'YEAR', openEnded: true, note: 'Annually in advance from activation. Three-year minimum term. The largest recurring cost (R3.3m a year at 60k).' },
    { key: 'platform-infra', type: 'UNIT_RECURRING', label: 'Platform network service — gateways', group: 'RECURRING', qty: { basis: 'FIXED', fixed: 1_182, per: 1, timing: INFRA }, costUsd: 3, marginPct: 40, period: 'YEAR', openEnded: true },
    { key: 'backhaul', type: 'UNIT_RECURRING', label: 'Fixed cellular backhaul — relays', group: 'RECURRING', qty: { basis: 'FIXED', fixed: 312, per: 1, timing: INFRA }, costUsd: 6, marginPct: 40, period: 'YEAR', openEnded: true },
    { key: 'mobile-cellular', type: 'UNIT_RECURRING', label: 'Mobile cellular + geolocation — vehicles', group: 'RECURRING', qty: { basis: 'DRIVER', driver: 'vehicles', per: 1, timing: INFRA }, costUsd: 24, marginPct: 40, period: 'YEAR', openEnded: true },
    {
      key: 'subscription',
      type: 'UNIT_RECURRING',
      label: 'Subscription — R16.50 per cylinder per month, all-in',
      group: 'RECURRING',
      enabled: false,
      unitCost: 0,
      unitPrice: 16.5,
      period: 'MONTH',
      termMonths: 36,
      note: 'Alternative to the capital route: G-Matrix funds hardware and commissioning; title passes at month 36.',
    },
  ],
  gates: [
    { month: 2, label: 'Phase 0 design sign-off' },
    { month: 6, label: 'Pilot go / no-go', probabilityPct: 70 },
  ],
  milestones: [
    { month: 1, label: 'Phase 0 survey starts' },
    { month: 8, label: 'Integration accepted' },
    { month: 18, label: 'Fleet fully tagged' },
  ],
  assumptions: [
    { label: 'Tag cost', value: '$4.80 manufacturer direct', status: 'CONFIRMED', impact: 'HIGH', note: 'Every cent on the tag is R600 of cost at 60k. Until own design clears tooling, we ship a badged manufacturer unit.' },
    { label: 'Infrastructure cost', value: 'Distributor list, 1,000-unit band', status: 'CONFIRMED', impact: 'MEDIUM', note: 'Sparq IoT list, 29 May 2026.' },
    { label: 'Exchange rate', value: 'R18.00 (spot ~R17.42)', status: 'ASSUMED', impact: 'HIGH', note: '3.3% cushion. Movement beyond ±3% passes through at cost — protects rand GP, not GM %.' },
    { label: 'Supply terms gap', value: '100% with order vs 50/50 + 30 days quoted', status: 'CONFIRMED', impact: 'HIGH', note: 'The gap is ours to fund; the wave structure keeps it manageable.' },
    { label: 'Own-tag development', value: 'Tooling, firmware, ICASA, BT SIG, testing', status: 'TBC', impact: 'HIGH', note: 'Excluded from the client price and from this model. Quote each line before the Phase 0 gate.' },
    { label: 'Gateway fitting', value: 'By the client', status: 'CONFIRMED', impact: 'LOW', note: 'G Matrix does not do installations. The client or its contractor fits the 300 gateways.' },
    { label: 'Hazardous-area classification', value: 'Unanswered', status: 'TBC', impact: 'MEDIUM', note: 'An intrinsic-safety route changes certification and unit cost.' },
    { label: 'Pilot go / no-go', value: '70% chance of Go', status: 'ASSUMED', impact: 'HIGH', note: 'Our estimate for the risk-weighted view; the client can stop at the pilot gate.' },
    { label: 'Deployment pace', value: '50% live by month 12, 100% by month 18', status: 'ASSUMED', impact: 'MEDIUM', note: 'Tags fitted as cylinders pass through the plants.' },
    { label: 'Break-even loss rate (client view)', value: '4.1% of the fleet a year', status: 'ASSUMED', impact: 'LOW', note: 'At R4,500 a cylinder. Lead with it.' },
  ],
  cases: [
    { key: 'band-1', label: 'Band 1 — 20,000 cylinders at 55%', description: 'Infrastructure fixed by the site footprint; only the tag count moves.', overrides: band(20_000, 55) },
    { key: 'band-2', label: 'Band 2 — 40,000 cylinders at 47.5%', description: 'Midpoint band.', overrides: band(40_000, 47.5) },
    {
      key: 'subscription',
      label: 'Subscription route — R16.50 for 36 months',
      description: 'G-Matrix funds R9.9m of hardware and commissioning; all-in rate covers the platform for the term.',
      overrides: [
        ...['tag', 'repeater-lv', 'repeater-hv', 'relay', 'mobile-relay', 'commissioning-tags', 'commissioning-infra', 'platform-tags', 'platform-infra', 'backhaul', 'mobile-cellular'].map((k) => ({ path: `streams.${k}.billing`, value: 'BUNDLED' })),
        ...['platform-tags', 'platform-infra', 'backhaul', 'mobile-cellular'].map((k) => ({ path: `streams.${k}.openEnded`, value: false })),
        { path: 'streams.subscription.enabled', value: true },
      ],
    },
  ],
};
