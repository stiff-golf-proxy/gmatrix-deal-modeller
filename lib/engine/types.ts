/**
 * Calculation engine types (brief §5).
 *
 * The engine is pure: no UI, no database, no I/O. Inputs → deterministic outputs.
 * Every amount is in ZAR excluding VAT. Nothing is rounded inside the engine; round only for display.
 * Months are integers: month 0 holds upfront items, months 1…n the contract months.
 */

export type ScenarioType = 'SALE' | 'RENTAL' | 'CUSTOM';
export type RevenueClass = 'HARDWARE' | 'ANNUITY';
export type CostFrequency = 'ONCE_OFF' | 'MONTHLY' | 'ANNUAL';
export type CostBasis = 'PER_UNIT' | 'PER_DEAL';
export type BillingTiming = 'ADVANCE' | 'ARREARS';
export type ServiceKind = 'ONCE_OFF' | 'RECURRING';
export type ServicePeriod = 'MONTH' | 'YEAR';

/**
 * A service sold alongside the hardware, with its own cost and price: commissioning, installation,
 * platform licences, connectivity. Quantity is already resolved (e.g. one per device).
 *  - ONCE_OFF: billed with the hardware (Hardware revenue). Cost falls at month 0.
 *  - RECURRING: cost and price are per unit per `period`. YEAR is billed yearly in advance,
 *    MONTH monthly like other fees. Annuity revenue; the price escalates with `escalationPct`,
 *    the cost with `costEscalationPct`.
 * On a RENTAL the customer pays one all-in fee, so service prices are not billed; costs still count.
 */
export interface ServiceInput {
  description: string;
  quantity: number;
  kind: ServiceKind;
  period?: ServicePeriod;
  unitCost: number;
  unitPrice: number;
  /** When this service rolls out relative to the deal's waves. Default: with each wave. */
  rolloutTiming?: RolloutTiming;
}

/**
 * Per-line timing within a phased rollout (ignored without one).
 *  - WAVES: a share of the quantity with every wave (the default).
 *  - FIRST: the whole quantity with the first wave, e.g. gateways and backhaul before any tags.
 * `leadMonths` moves the line's orders and go-lives that many months earlier (negative = later),
 * never before month 0. `lagMonths` gives the line its own order-to-go-live time (e.g. gateways live
 * a month after ordering, tags three).
 */
export interface RolloutTiming {
  mode: 'WAVES' | 'FIRST';
  leadMonths: number;
  /** Months from ordering to go-live for this line, instead of the rollout's `activationLagMonths`. */
  lagMonths?: number;
}

/** A share of an amount falling in a given month (month 0 = order). */
export interface PaymentMilestone {
  month: number;
  pct: number;
}

/** RENTAL: an all-in monthly fee per counted unit (per cylinder, per site), on top of any line fees. */
export interface SubscriptionInput {
  description: string;
  quantity: number;
  monthlyRate: number;
  /** When the subscription's units go live relative to the deal's waves. Default: with each wave. */
  rolloutTiming?: RolloutTiming;
}

export interface LineInput {
  id?: string;
  description: string;
  quantity: number;
  /** G Matrix's cost per unit (snapshotted from the catalogue). */
  unitCost: number;
  /** Price per unit charged once for the hardware. Used by SALE and CUSTOM; ignored by RENTAL. */
  unitSalePrice?: number;
  /** Monthly fee per unit (rental / service / monitoring). Escalates annually by `escalationPct`. */
  monthlyFee?: number;
  /** When this line rolls out relative to the deal's waves. Default: with each wave. */
  rolloutTiming?: RolloutTiming;
}

export interface AdditionalCostInput {
  id?: string;
  label: string;
  amount: number;
  frequency: CostFrequency;
  basis: CostBasis;
  classification: RevenueClass;
}

export interface OwnCashFunding {
  type: 'OWN_CASH';
}

export interface FunderFunding {
  type: 'FUNDER';
  /** Share of the hardware cost the funder pays, 0–100. */
  fundedPct: number;
  /** Deposit G Matrix pays the funder at month 0, as % of the funded amount. Reduces the principal. */
  depositPct: number;
  /** Nominal annual interest rate, %. Monthly rate = annual / 12. */
  annualRatePct: number;
  termMonths: number;
  /** Balloon payable with the final instalment, as % of the principal. */
  balloonPct: number;
  /** Once-off funder fee in rand, paid at month 0. */
  upfrontFee: number;
}

export type FundingInput = OwnCashFunding | FunderFunding;

/** Custom / instalment schedule (§11.4). Applies to the hardware price on the lines. */
export interface CustomScheduleInput {
  /** Deposit as % of the total hardware price, paid at month 0. 100 = upfront hardware charge. */
  depositPct: number;
  /** Number of instalments for the balance. 0 = balance due in full at the deferred start month. */
  instalments: number;
  /** Months between instalments (1 = monthly, 3 = quarterly, 12 = annual). */
  frequencyMonths: number;
  /** Nominal annual interest on the instalment balance, %. */
  annualRatePct: number;
  /** Months before customer instalments and service fees begin. 0 = no deferral. */
  deferredStartMonths: number;
}

export interface ScenarioInput {
  type: ScenarioType;
  termMonths: number;
  lines: LineInput[];
  /** Once-off installation / onboarding fee charged to the customer at month 0. */
  installationFee: number;
  /** Annual escalation on monthly fees, %. Steps up every 12 contract months. */
  escalationPct: number;
  /** Annual platform access fee per unit (SALE). Billed yearly in advance. */
  platformFeeAnnual: number;
  additionalCosts: AdditionalCostInput[];
  /** Annual discount rate / cost of capital, % (effective annual). */
  discountRatePct: number;
  funding: FundingInput;
  custom?: CustomScheduleInput;
  /** When monthly fees are received. Default ARREARS (months 1…n). */
  billingTiming?: BillingTiming;
  /** Month the customer pays the hardware price on a SALE (0 = on delivery, 1 = 30-day terms). */
  salePaymentMonth?: number;
  /** Services with their own cost and price (commissioning, platform, connectivity). */
  services?: ServiceInput[];
  /** SALE: when the customer pays hardware + once-off services, e.g. 50% at 0 and 50% at 2. Overrides salePaymentMonth. Must total 100. */
  capitalSchedule?: PaymentMilestone[];
  /** When G Matrix pays its own-cash share of the hardware cost. Default: 100% at month 0. Must total 100. */
  supplierSchedule?: PaymentMilestone[];
  /** RENTAL only: all-in fee per counted unit per month. */
  subscription?: SubscriptionInput;
  /** Annual increase on recurring service costs, %. Default 0. */
  costEscalationPct?: number;
  /** Phased deployment. Without it everything is ordered and activated at month 0. */
  rollout?: RolloutInput;
}

/**
 * Phased deployment: each wave is a share of every line, service and subscription quantity, ordered in
 * `month`. Hardware purchase, supplier and customer capital milestones follow the order month; the wave
 * goes live `activationLagMonths` later, when its commissioning cost falls and its recurring charges
 * start. Each wave runs for the full term from its own go-live.
 */
export interface RolloutInput {
  waves: PaymentMilestone[];
  activationLagMonths: number;
}

export interface MonthRow {
  month: number;
  inflowHardware: number;
  inflowAnnuity: number;
  inflow: number;
  outflowHardwarePurchase: number;
  outflowAdditional: number;
  /** Service costs (once-off and recurring). */
  outflowServices: number;
  outflowFunding: number;
  outflow: number;
  net: number;
  cumulative: number;
  /** Recurring fees less direct monthly costs and funder repayments — feeds Overhead Coverage (§6.1). */
  annuityContribution: number;
}

export interface AmortisationRow {
  month: number;
  opening: number;
  payment: number;
  interest: number;
  principal: number;
  balloon: number;
  closing: number;
}

export interface ClassSplit {
  hardware: number;
  annuity: number;
  total: number;
}

export interface ScenarioResult {
  type: ScenarioType;
  termMonths: number;
  horizonMonths: number;
  units: number;
  revenue: ClassSplit;
  costs: {
    hardware: number;
    additional: number;
    /** Once-off and recurring service costs over the term. */
    services: number;
    funding: number;
    total: number;
    byClass: ClassSplit;
  };
  grossProfit: ClassSplit;
  /** Gross margin as a fraction (0.25 = 25%). null where revenue is zero. */
  grossMargin: { hardware: number | null; annuity: number | null; total: number | null };
  mrr: number;
  arr: number;
  tcv: number;
  npv: number;
  /** Annualised IRR as a fraction. null = n/a — see `irrStatus` for why. */
  irr: number | null;
  /**
   * OK, or why IRR is not shown: NO_INVESTMENT (cumulative cash never goes negative, so there is
   * nothing to earn a return on — e.g. a sale paid upfront), NO_SIGN_CHANGE, or NOT_FOUND.
   */
  irrStatus: 'OK' | 'NO_INVESTMENT' | 'NO_SIGN_CHANGE' | 'NOT_FOUND';
  /** First month from which cumulative cash stays ≥ 0. null if it never recovers within the horizon. */
  paybackMonth: number | null;
  /** Largest cash shortfall (positive rand amount, 0 if cumulative cash is never negative). */
  peakCashRequirement: number;
  peakCashMonth: number | null;
  totals: { inflow: number; outflow: number; net: number };
  months: MonthRow[];
  funderSchedule: AmortisationRow[] | null;
  /** What the customer pays each month (equals G Matrix inflows) — used for customer ROI / TCO. */
  customerPayments: number[];
  warnings: string[];
}
