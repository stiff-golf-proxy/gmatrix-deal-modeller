/**
 * Programme model: one opportunity described as a set of revenue streams on a shared deployment
 * timeline, rather than as a Sale / Rental scenario. Built for the deals G Matrix actually writes —
 * a development fee beside hardware that can be bought or rented, per-unit connectivity, fixed
 * platform and exclusivity fees, a multi-year rollout, gated co-development with fee credits.
 *
 * The zod schema is the single source of truth: the builder, the import and the server action all
 * validate against it, and the TypeScript types are inferred from it.
 *
 * Conventions (see docs/programme-model.md):
 *  - Month 1 is the first month of the programme (order / deposit). Amounts in rand excluding VAT.
 *  - Every price and cost carries a status: CONFIRMED, ASSUMED (an estimate we have reasoned about)
 *    or TBC (a placeholder — not yet known). The confidence view weights these by rand value.
 */

import { z } from 'zod';

export const STATUSES = ['CONFIRMED', 'ASSUMED', 'TBC'] as const;
export const status = z.enum(STATUSES);
export type Status = z.infer<typeof status>;

export const GROUPS = ['DEVELOPMENT', 'HARDWARE', 'RENTAL', 'RECURRING', 'FIXED'] as const;
export const group = z.enum(GROUPS);
export type StreamGroup = z.infer<typeof group>;

const num = z.number().finite();
const nonNeg = num.min(0);
const month = z.number().int().min(1).max(240);
const offset = z.number().int().min(-24).max(120);
const key = z.string().min(1).max(40).regex(/^[a-z0-9-]+$/, 'Use lower-case letters, digits and hyphens.');

/** A share of an amount in a month (absolute) or at an offset from deployment (relative). */
const share = z.object({ month: month, pct: nonNeg.max(100) });
const offsetShare = z.object({ offset, pct: nonNeg.max(100) });

export const driver = z.object({
  key,
  label: z.string().min(1).max(80),
  unit: z.string().max(30).default(''),
  value: nonNeg,
  status: status.default('CONFIRMED'),
  note: z.string().max(400).optional(),
});

/** One phase of the main deployment: `units` (or `pct` of the rollout driver) spread evenly from start to end month. */
export const phase = z.object({
  label: z.string().min(1).max(60),
  startMonth: month,
  endMonth: month,
  units: nonNeg.optional(),
  pct: nonNeg.max(100).optional(),
});

export const rollout = z.object({
  /** What is being deployed: trucks, cylinders, buttons, access points. */
  unitLabel: z.string().min(1).max(40),
  /** Sizes phases given as `pct`. */
  driver: key.optional(),
  phases: z.array(phase).max(24),
});

/**
 * How many of a stream's units there are and when they deploy.
 *  ROLLOUT: follows the deployment curve × `per` (e.g. one kit per truck).
 *  DRIVER: driver value × `per` in total (e.g. 2 repeaters per garage), deployed in proportion to the curve unless `timing` is set.
 *  FIXED: `fixed` units, deployed in proportion to the curve unless `timing` is set.
 */
export const quantity = z.object({
  basis: z.enum(['ROLLOUT', 'DRIVER', 'FIXED']).default('ROLLOUT'),
  driver: key.optional(),
  per: nonNeg.default(1),
  fixed: nonNeg.optional(),
  timing: z.object({ startMonth: month, endMonth: month }).optional(),
});
export type Quantity = z.infer<typeof quantity>;

/** Cost in rand, or in dollars × FX (× landed factor for imported hardware). */
const costFields = {
  unitCost: nonNeg.default(0),
  costUsd: nonNeg.optional(),
  landed: z.boolean().optional(),
  costStatus: status.default('CONFIRMED'),
};
/** Price set by hand, or from a target margin on selling price (rounded to the programme's roundTo). */
const priceFields = {
  unitPrice: nonNeg.default(0),
  marginPct: nonNeg.max(95).nullable().optional(),
  priceStatus: status.default('CONFIRMED'),
};

const base = {
  key,
  label: z.string().min(1).max(100),
  group,
  note: z.string().max(600).optional(),
  enabled: z.boolean().default(true),
  /**
   * BILLED (default): the customer pays this stream's price. BUNDLED: the cost still falls but the
   * price is carried inside another stream — e.g. hardware inside an all-in subscription.
   */
  billing: z.enum(['BILLED', 'BUNDLED']).default('BILLED'),
};

/** A once-off project: development, survey, design. Cost spread evenly over its months; price by payment milestones. */
export const projectStream = z.object({
  ...base,
  type: z.literal('PROJECT'),
  price: nonNeg.default(0),
  priceStatus: status.default('CONFIRMED'),
  cost: nonNeg.default(0),
  costStatus: status.default('CONFIRMED'),
  costMonths: z.object({ startMonth: month, endMonth: month }),
  payments: z.array(share).max(12).default([]),
  /** Credit the fee against these streams' invoices until it is used up (e.g. a development fee credited against orders). */
  creditAgainst: z.array(key).max(10).default([]),
});

/** Units sold outright. Customer and supplier payments at offsets from each unit's deployment month. */
export const unitSaleStream = z.object({
  ...base,
  type: z.literal('UNIT_SALE'),
  qty: quantity.default({ basis: 'ROLLOUT', per: 1 }),
  /** Share of the deployed units that take this route (the rest rent, for example). */
  sharePct: nonNeg.max(100).default(100),
  ...costFields,
  ...priceFields,
  customerTerms: z.array(offsetShare).max(8).default([{ offset: 0, pct: 100 }]),
  supplierTerms: z.array(offsetShare).max(8).default([{ offset: 0, pct: 100 }]),
});

/** Units rented: G Matrix buys the unit at deployment and earns a monthly rent for the term. */
export const unitRentalStream = z.object({
  ...base,
  type: z.literal('UNIT_RENTAL'),
  qty: quantity.default({ basis: 'ROLLOUT', per: 1 }),
  sharePct: nonNeg.max(100).default(100),
  ...costFields,
  monthlyRent: nonNeg.default(0),
  priceStatus: status.default('CONFIRMED'),
  termMonths: z.number().int().min(1).max(120).default(36),
  /** Share of rent never collected (bad debt, unrecovered losses). */
  badDebtPct: nonNeg.max(100).default(0),
  /** Warranty replacements, % of unit cost per year of the term. */
  warrantyPctPerYear: nonNeg.max(100).default(0),
});

/** A per-unit service: connectivity, data, platform per device. Runs `termMonths` from each unit's deployment. */
export const unitRecurringStream = z.object({
  ...base,
  type: z.literal('UNIT_RECURRING'),
  qty: quantity.default({ basis: 'ROLLOUT', per: 1 }),
  sharePct: nonNeg.max(100).default(100),
  ...costFields,
  ...priceFields,
  period: z.enum(['MONTH', 'YEAR']).default('MONTH'),
  termMonths: z.number().int().min(1).max(240).default(36),
  /** Runs to the end of the horizon instead of for `termMonths` (an evergreen service). */
  openEnded: z.boolean().default(false),
  /** Share of units that renew each year after the first. 100 = no churn. */
  renewalPct: nonNeg.max(100).default(100),
});

/** A fixed monthly fee: portal hosting, exclusivity, a platform licence. */
export const fixedRecurringStream = z.object({
  ...base,
  type: z.literal('FIXED_RECURRING'),
  monthlyPrice: nonNeg.default(0),
  priceStatus: status.default('CONFIRMED'),
  monthlyCost: nonNeg.default(0),
  costStatus: status.default('CONFIRMED'),
  startMonth: month,
  months: z.number().int().min(1).max(240),
});

export const stream = z.discriminatedUnion('type', [projectStream, unitSaleStream, unitRentalStream, unitRecurringStream, fixedRecurringStream]);
export type Stream = z.infer<typeof stream>;
export type ProjectStream = z.infer<typeof projectStream>;
export type UnitSaleStream = z.infer<typeof unitSaleStream>;
export type UnitRentalStream = z.infer<typeof unitRentalStream>;
export type UnitRecurringStream = z.infer<typeof unitRecurringStream>;
export type FixedRecurringStream = z.infer<typeof fixedRecurringStream>;

/** A decision point. With a probability it also discounts everything after it in the risk-weighted view. */
export const gate = z.object({
  month,
  label: z.string().min(1).max(80),
  probabilityPct: nonNeg.max(100).optional(),
});

export const assumption = z.object({
  label: z.string().min(1).max(120),
  value: z.string().max(120),
  status,
  impact: z.enum(['HIGH', 'MEDIUM', 'LOW']).default('MEDIUM'),
  note: z.string().max(600).optional(),
});

/** Set a value anywhere in the programme by path, e.g. "streams.kit-rental.monthlyRent" or "drivers.trucks.value". */
export const override = z.object({ path: z.string().min(1).max(120), value: z.unknown() });
export type Override = z.infer<typeof override>;

export const programmeCase = z.object({
  key,
  label: z.string().min(1).max(80),
  description: z.string().max(400).default(''),
  overrides: z.array(override).max(40),
});
export type ProgrammeCase = z.infer<typeof programmeCase>;

export const ARCHETYPES = {
  RESELLER_PLATFORM: 'Reseller platform: development, buy or rent, exclusivity',
  FLEET_PROGRAMME: 'Fleet programme: capital or subscription, phased rollout',
  CHANNEL_SUPPLY: 'Channel supply: hardware and annual renewals through a partner',
  CO_DEVELOPMENT: 'Co-development: gated engineering, preferred supplier',
  OTHER: 'Other',
} as const;

export const programmeSchema = z.object({
  version: z.literal(1).default(1),
  archetype: z.enum(Object.keys(ARCHETYPES) as [keyof typeof ARCHETYPES, ...(keyof typeof ARCHETYPES)[]]).default('OTHER'),
  headline: z.string().max(600).default(''),
  /** Documents the figures were taken from. */
  sources: z.array(z.string().max(200)).max(20).default([]),
  horizonMonths: z.number().int().min(6).max(240),
  /** "First N months" figures (e.g. the 36-month window). */
  windowMonths: z.number().int().min(1).max(240).default(36),
  discountRatePct: nonNeg.max(100).default(12),
  /** Charged monthly on the funded book's negative balance. */
  fundingRatePct: nonNeg.max(100).default(12),
  /** RENTAL_BOOK: interest on the rented hardware's own balance (rental streams only). PROGRAMME: on the whole programme's balance. NONE: no funding cost. */
  fundingBasis: z.enum(['RENTAL_BOOK', 'PROGRAMME', 'NONE']).default('RENTAL_BOOK'),
  fxRate: nonNeg.default(18),
  landedFactor: nonNeg.default(1),
  /** Margin-priced units round to the nearest R x (0 = to the cent). */
  roundTo: nonNeg.default(0),
  /** Annual increase on recurring prices (unit and fixed fees), stepping on each anniversary of a unit's start. */
  escalationPct: nonNeg.max(50).default(0),
  costEscalationPct: nonNeg.max(50).default(0),
  drivers: z.array(driver).max(20).default([]),
  rollout: rollout,
  streams: z.array(stream).min(1).max(40),
  gates: z.array(gate).max(12).default([]),
  milestones: z.array(z.object({ month, label: z.string().min(1).max(80) })).max(20).default([]),
  assumptions: z.array(assumption).max(30).default([]),
  cases: z.array(programmeCase).max(12).default([]),
});

export type ProgrammeInput = z.infer<typeof programmeSchema>;
/** What callers write: defaults filled in by `programmeSchema.parse`. */
export type ProgrammeDraft = z.input<typeof programmeSchema>;
