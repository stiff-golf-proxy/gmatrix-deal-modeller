/**
 * The customer proposal as data (brief §7). Built from engine results by one pure function, and
 * rendered three ways — the preview, Customer mode and the PDF — so they always agree.
 *
 * By construction it holds only customer-facing figures: prices, fees, VAT, the customer's own
 * return and TCO. No cost prices, margins, NPV, IRR or funding details are ever copied in.
 */

import { z } from 'zod';
import { customerRoi, runScenario, totalCostOfOwnership, withVat, type ScenarioResult } from '@/lib/engine';
import { toEngineInput, type ScenarioDraft } from '@/lib/deals/scenario';
import type { ProgrammeInput } from '@/lib/programme';
import { buildProgrammeOffer, type ProgrammeOffer } from './programme';

export const proposalSettingsSchema = z.object({
  theftCosts: z.array(z.object({ label: z.string().trim().min(1).max(80), annualAmount: z.number().finite().min(0).max(1e10) })).max(12),
  reductionPct: z.number().min(0).max(100),
  optionIds: z.array(z.string()).max(6), // scenarios shown as options; empty = automatic
  validityDays: z.number().int().min(1).max(180),
  intro: z.string().trim().max(600),
  /** Opportunity-model lines left out of the proposal (by stream key). */
  hiddenStreams: z.array(z.string()).max(60).default([]),
});

export type ProposalSettings = z.infer<typeof proposalSettingsSchema>;

export const DEFAULT_THEFT_LINES = ['Replacement cable', 'Downtime / lost production', 'Security costs', 'Insurance excess'];

export function defaultProposalSettings(validityDays: number): ProposalSettings {
  return { theftCosts: DEFAULT_THEFT_LINES.map((label) => ({ label, annualAmount: 0 })), reductionPct: 70, optionIds: [], validityDays, intro: '', hiddenStreams: [] };
}

export interface Money3 {
  excl: number;
  vat: number;
  incl: number;
}

export interface ProposalOption {
  id: string;
  name: string;
  structure: 'Sale' | 'Monthly service' | 'Payment plan';
  termMonths: number;
  recommended: boolean;
  lines: { description: string; quantity: number; unitPrice: number | null; unitMonthly: number | null; unitAnnual?: number | null }[];
  units: number;
  /** Per-unit monthly fee when every line has the same fee, for the headline. */
  headlineUnitMonthly: number | null;
  monthly: Money3 | null;
  upfront: Money3;
  platformFeeAnnualPerUnit: number | null;
  escalationPct: number;
  schedule: string | null;
  totalOverTerm: Money3;
}

export interface ProposalModel {
  reference: string;
  issuedOn: string;
  validUntil: string;
  companyName: string;
  customer: { name: string; contact: string | null; address: string | null; registrationNo: string | null };
  title: string;
  intro: string;
  vatRatePct: number;
  options: ProposalOption[];
  /** Set when the deal is priced by its opportunity model rather than quote scenarios. */
  programme: ProgrammeOffer | null;
  roi: null | {
    lines: { label: string; annualAmount: number }[];
    annualTheftCost: number;
    reductionPct: number;
    annualSaving: number;
    roiPct: number | null;
    paybackMonth: number | null;
    netBenefit: number;
    termMonths: number;
  };
  tco: null | { termMonths: number; buyTotal: number; serviceTotal: number; serviceSaving: number; serviceIncludes: string[] };
  keyTerms: string[];
}

const STRUCTURE = { SALE: 'Sale', RENTAL: 'Monthly service', CUSTOM: 'Payment plan' } as const;
export const SERVICE_INCLUDES = ['Tracking devices, installed', 'Monitoring platform and alerts', 'Support', 'Firmware and platform upgrades', 'Device replacement'];

function safeRun(d: ScenarioDraft): ScenarioResult | null {
  try {
    return d.lines.length || d.services.length ? runScenario(toEngineInput(d)) : null;
  } catch {
    return null;
  }
}

/** Options shown: the user's choice, else the selected scenario plus every other non-sale scenario (max 3). */
export function pickOptions(scenarios: ScenarioDraft[], selectedId: string, optionIds: string[]): ScenarioDraft[] {
  if (optionIds.length) return optionIds.map((id) => scenarios.find((s) => s.id === id)).filter((s): s is ScenarioDraft => !!s);
  const selected = scenarios.find((s) => s.id === selectedId) ?? scenarios[0];
  if (!selected) return [];
  const others = scenarios.filter((s) => s.id !== selected.id && s.type === selected.type && s.lines.length);
  return [selected, ...others].slice(0, 3).sort((a, b) => a.termMonths - b.termMonths);
}

export function buildProposal(input: {
  reference: string;
  title: string;
  companyName: string;
  customer: ProposalModel['customer'];
  scenarios: ScenarioDraft[];
  selectedId: string;
  settings: ProposalSettings;
  vatRatePct: number;
  today: Date;
  /** The deal's opportunity model; used when no scenario can be shown. */
  programme?: ProgrammeInput | null;
}): ProposalModel {
  const { scenarios, settings, vatRatePct } = input;
  const v = (n: number) => withVat(n, vatRatePct);
  const chosen = pickOptions(scenarios, input.selectedId, settings.optionIds);
  const runs = chosen.map((d) => ({ d, r: safeRun(d) })).filter((x): x is { d: ScenarioDraft; r: ScenarioResult } => !!x.r);
  const recommendedId = runs.find((x) => x.d.id === input.selectedId)?.d.id ?? runs[0]?.d.id;

  const options: ProposalOption[] = runs.map(({ d, r }) => {
    const units = r.units;
    const fees = d.type === 'SALE' ? [] : d.lines.filter((l) => l.quantity > 0).map((l) => l.monthlyFee);
    const subscription = d.type === 'RENTAL' && d.subscription.enabled && d.subscription.quantity > 0 ? d.subscription : null;
    const sameFee = subscription && fees.every((f) => f === 0) ? subscription.monthlyRate : fees.length > 0 && fees.every((f) => Math.abs(f - fees[0]!) < 0.005) ? fees[0]! : null;
    // Services the customer pays for separately (a rental's fee is all-in; items quoted later are left out).
    const serviceLines = d.type === 'RENTAL' ? [] : d.services.filter((x) => !x.tbc && x.quantity > 0).map((x) => ({ description: x.description, quantity: x.quantity, unitPrice: x.kind === 'ONCE_OFF' ? x.unitPrice : null, unitMonthly: x.kind === 'RECURRING' && x.period === 'MONTH' ? x.unitPrice : null, unitAnnual: x.kind === 'RECURRING' && x.period === 'YEAR' ? x.unitPrice : null }));
    const subscriptionLine = subscription ? [{ description: subscription.label, quantity: subscription.quantity, unitPrice: null, unitMonthly: subscription.monthlyRate, unitAnnual: null }] : [];
    const monthlyBase = d.type === 'SALE' ? 0 : r.mrr;
    const upfront = r.customerPayments[0] ?? 0;
    const total = r.customerPayments.reduce((s, p) => s + p, 0);
    return {
      id: d.id,
      name: d.type === 'SALE' ? 'Buy outright' : `${d.termMonths}-month ${d.type === 'CUSTOM' ? 'payment plan' : 'service'}`,
      structure: STRUCTURE[d.type],
      termMonths: d.termMonths,
      recommended: d.id === recommendedId && runs.length > 1,
      lines: [
        ...d.lines.filter((l) => l.quantity > 0).map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: d.type === 'RENTAL' ? null : l.unitSalePrice, unitMonthly: d.type === 'SALE' || (subscription && l.monthlyFee === 0) ? null : l.monthlyFee, unitAnnual: null })),
        ...serviceLines,
        ...subscriptionLine,
      ],
      units,
      headlineUnitMonthly: sameFee,
      monthly: monthlyBase > 0 ? v(monthlyBase) : null,
      upfront: v(upfront),
      platformFeeAnnualPerUnit: d.type === 'SALE' && d.platformFeeAnnual > 0 ? d.platformFeeAnnual : null,
      escalationPct: d.type === 'SALE' ? 0 : d.escalationPct,
      schedule: d.type === 'CUSTOM' ? `${d.custom.depositPct}% deposit, then ${d.custom.instalments} instalment${d.custom.instalments === 1 ? '' : 's'} every ${d.custom.frequencyMonths === 1 ? 'month' : `${d.custom.frequencyMonths} months`}${d.custom.annualRatePct ? ` at ${d.custom.annualRatePct}% interest` : ''}${d.custom.deferredStartMonths ? `, starting after ${d.custom.deferredStartMonths} months` : ''}` : null,
      totalOverTerm: v(total),
    };
  });

  // A deal priced by its opportunity model (and no quote scenario to show) gets the programme offer instead.
  let programme: ProgrammeOffer | null = null;
  if (!options.length && input.programme) {
    try {
      programme = buildProgrammeOffer(input.programme, settings.hiddenStreams);
    } catch {
      programme = null;
    }
  }

  // ROI only when the customer's theft costs have been entered (design decision 4).
  const theft = settings.theftCosts.filter((l) => l.annualAmount > 0);
  const rec = runs.find((x) => x.d.id === recommendedId);
  let roi: ProposalModel['roi'] = null;
  if (theft.length && rec && !programme) {
    const c = customerRoi({ theftCosts: theft, reductionPct: settings.reductionPct, customerPayments: rec.r.customerPayments, termMonths: rec.r.termMonths });
    roi = { lines: theft, annualTheftCost: c.annualTheftCost, reductionPct: settings.reductionPct, annualSaving: c.annualSaving, roiPct: c.roi, paybackMonth: c.paybackMonth, netBenefit: c.netBenefit, termMonths: rec.r.termMonths };
  }

  // TCO: buying vs the recommended service, when the deal has both.
  let tco: ProposalModel['tco'] = null;
  const sale = scenarios.filter((s) => s.type === 'SALE').map((d) => ({ d, r: safeRun(d) })).find((x) => x.r);
  if (sale?.r && rec && rec.d.type !== 'SALE') {
    const buyAtTerm = safeRun({ ...sale.d, termMonths: rec.d.termMonths }) ?? sale.r;
    const t = totalCostOfOwnership(buyAtTerm, rec.r);
    tco = { termMonths: rec.d.termMonths, buyTotal: t.buy.total, serviceTotal: t.service.total, serviceSaving: t.serviceSaving, serviceIncludes: SERVICE_INCLUDES };
  }

  const validUntil = new Date(input.today.getTime() + settings.validityDays * 86_400_000);
  const anyRental = runs.some((x) => x.d.type === 'RENTAL');
  const escalations = [...new Set(options.filter((o) => o.escalationPct > 0).map((o) => o.escalationPct))];
  const programmeTerms = programme
    ? [
        ...(programme.escalationPct > 0 ? [`Recurring prices increase by ${programme.escalationPct}% on each anniversary of the start date.`] : []),
        'Month 1 is the month the order is placed. Quantities, the rollout and the indicative values are a plan; invoices follow actual deliveries and activations.',
        ...(programme.lines.some((l) => l.group === 'RENTAL') ? ['Equipment supplied on a monthly service remains the property of G Matrix.'] : []),
      ]
    : [];
  const keyTerms = [
    `All prices are in rand and exclude VAT unless stated. VAT is charged at ${vatRatePct}%.`,
    ...programmeTerms,
    ...(escalations.length ? [`Monthly fees increase by ${escalations.join('% or ')}% on each anniversary of the start date.`] : []),
    ...(anyRental ? ['Devices supplied under a monthly service remain the property of G Matrix.', 'The minimum term is the term of the option chosen, from the installation date.'] : []),
    `This proposal is valid until ${fmtDate(validUntil)}.`,
    'Subject to G Matrix’s standard terms and a signed agreement.',
  ];

  return {
    reference: input.reference,
    issuedOn: fmtDate(input.today),
    validUntil: fmtDate(validUntil),
    companyName: input.companyName,
    customer: input.customer,
    title: input.title,
    intro: settings.intro,
    vatRatePct,
    options,
    programme,
    roi,
    tco,
    keyTerms,
  };
}

export function fmtDate(d: Date): string {
  return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });
}
