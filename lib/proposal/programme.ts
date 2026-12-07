/**
 * The customer-facing side of an opportunity model, for the proposal. Built by one pure function
 * from the programme and its engine run, so the preview, Customer mode and the PDF agree.
 *
 * Only what the customer pays and when is copied in: prices, payment milestones, terms, indicative
 * quantities, the rollout and the milestones. Costs, margins, funding, gate probabilities, stream
 * notes, cases and the assumption register are internal and are never read here.
 */

import { runProgramme, type ProgrammeInput, type Stream } from '@/lib/programme';
import type { StreamGroup } from '@/lib/programme/schema';

export interface OfferLine {
  key: string;
  label: string;
  group: StreamGroup;
  /** How the price is charged, e.g. "once off", "per unit", "per unit / month". */
  basis: string;
  price: number;
  /** Indicative quantity over the programme; null for once-off fees and fixed fees. */
  quantity: number | null;
  /** Payment terms and duration, in words. */
  terms: string;
  /** Indicative value over the programme, excl. VAT. */
  value: number;
}

export interface ProgrammeOffer {
  horizonMonths: number;
  unitLabel: string;
  lines: OfferLine[];
  rollout: { label: string; fromMonth: number; toMonth: number; units: number }[];
  milestones: { month: number; label: string }[];
  totalValue: number;
  firstYearValue: number;
  escalationPct: number;
}

const GROUP_ORDER: StreamGroup[] = ['DEVELOPMENT', 'HARDWARE', 'RENTAL', 'RECURRING', 'FIXED'];
const n = (v: number) => Math.round(v).toLocaleString('en-ZA');
const plural = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;

function offsetTerms(terms: { offset: number; pct: number }[]): string {
  const live = terms.filter((t) => t.pct > 0);
  if (live.length === 1 && live[0]!.offset === 0) return 'Payable on delivery';
  return live.map((t) => `${t.pct}% ${t.offset < 0 ? `${plural(-t.offset, 'month')} before delivery` : t.offset === 0 ? 'on delivery' : `${plural(t.offset, 'month')} after delivery`}`).join(', ');
}

function lineFor(s: Stream, r: { units: number; unitPrice: number; revenue: number }, p: ProgrammeInput, labels: Map<string, string>): OfferLine | null {
  const common = { key: s.key, label: s.label, group: s.group, value: r.revenue };
  switch (s.type) {
    case 'PROJECT': {
      if (s.price <= 0) return null;
      const pays = s.payments.filter((x) => x.pct > 0);
      const credit = s.creditAgainst.map((k) => labels.get(k)).filter(Boolean);
      return {
        ...common,
        basis: 'once off',
        price: s.price,
        quantity: null,
        terms: [pays.length ? pays.map((x) => `${x.pct}% in month ${x.month}`).join(', ') : 'Payable on completion', credit.length ? `credited against ${credit.join(' and ')} invoices` : ''].filter(Boolean).join('; '),
      };
    }
    case 'UNIT_SALE':
      return r.unitPrice > 0 ? { ...common, basis: 'per unit', price: r.unitPrice, quantity: r.units, terms: offsetTerms(s.customerTerms) } : null;
    case 'UNIT_RENTAL':
      return s.monthlyRent > 0 ? { ...common, basis: 'per unit / month', price: s.monthlyRent, quantity: r.units, terms: `${s.termMonths}-month minimum term from installation; the unit remains G Matrix’s property` } : null;
    case 'UNIT_RECURRING': {
      if (r.unitPrice <= 0) return null;
      const per = s.period === 'YEAR' ? 'year' : 'month';
      const term = s.openEnded ? `Ongoing from activation, billed ${s.period === 'YEAR' ? 'annually in advance' : 'monthly'}` : `${s.termMonths}-month term from activation, billed ${s.period === 'YEAR' ? 'annually in advance' : 'monthly'}`;
      return { ...common, basis: `per unit / ${per}`, price: r.unitPrice, quantity: r.units, terms: term };
    }
    case 'FIXED_RECURRING':
      return s.monthlyPrice > 0 ? { ...common, basis: 'per month', price: s.monthlyPrice, quantity: null, terms: `From month ${s.startMonth} for ${plural(s.months, 'month')}` } : null;
  }
  void p;
}

export function buildProgrammeOffer(p: ProgrammeInput, hidden: string[] = []): ProgrammeOffer {
  const r = runProgramme(p);
  const labels = new Map(p.streams.map((s) => [s.key, s.label]));
  const byKey = new Map(r.streams.map((s) => [s.key, s]));
  const lines = p.streams
    .filter((s) => s.enabled && s.billing === 'BILLED' && !hidden.includes(s.key))
    .map((s) => {
      const sr = byKey.get(s.key);
      return sr ? lineFor(s, sr, p, labels) : null;
    })
    .filter((l): l is OfferLine => !!l)
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  const billed = new Set(lines.map((l) => l.key));
  // What the customer is invoiced each month across the lines shown (before VAT).
  const invoiced = Array.from({ length: r.horizon }, (_, m) => r.streams.filter((s) => billed.has(s.key)).reduce((t, s) => t + (s.inflow[m] ?? 0), 0));
  const drv = p.rollout.driver ? (p.drivers.find((d) => d.key === p.rollout.driver)?.value ?? 0) : 0;
  return {
    horizonMonths: r.horizon,
    unitLabel: p.rollout.unitLabel,
    lines,
    rollout: p.rollout.phases.map((ph) => ({ label: ph.label, fromMonth: Math.min(ph.startMonth, ph.endMonth), toMonth: Math.max(ph.startMonth, ph.endMonth), units: Math.round(ph.units ?? ((ph.pct ?? 0) / 100) * drv) })),
    // Gates are shown as milestones; their odds are internal.
    milestones: [...p.gates.map((g) => ({ month: g.month, label: g.label })), ...p.milestones].sort((a, b) => a.month - b.month),
    totalValue: lines.reduce((t, l) => t + l.value, 0),
    firstYearValue: invoiced.slice(0, 12).reduce((t, v) => t + v, 0),
    escalationPct: p.escalationPct,
  };
}

export const OFFER_GROUP_LABEL: Record<StreamGroup, string> = {
  DEVELOPMENT: 'Development',
  HARDWARE: 'Equipment',
  RENTAL: 'Equipment on a monthly service',
  RECURRING: 'Services',
  FIXED: 'Fixed monthly fees',
};

/** Indicative quantity for a line: blank for once-off and fixed fees, "Option" for an alternative nobody takes in the base plan. */
export const describeQuantity = (q: number | null) => (q === null ? '' : q === 0 ? 'Option' : n(q));
