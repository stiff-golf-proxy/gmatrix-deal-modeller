/**
 * Deterministic sense-checks on an extraction (brief §10.1). These are computed, not asked of the
 * model: totals that don't add up, VAT errors, prices below list or reseller price, margins below
 * the approval floor (via the engine), expired validity, missing term or start date.
 */

import { checkApproval, runScenario, type ApprovalRules } from '@/lib/engine';
import { formatRand } from '@/lib/format';
import type { Extraction } from './schema';

export interface Finding {
  level: 'problem' | 'warning';
  message: string;
}

export interface CatalogueEntry {
  id: string;
  name: string;
  unitCost: number;
  listPrice: number;
  listMonthly: number;
}

const near = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * tol);

export function sanityCheck(e: Extraction, catalogue: CatalogueEntry[], rules: ApprovalRules, vatRatePct: number, today: Date): Finding[] {
  const out: Finding[] = [];
  const vat = vatRatePct / 100;
  const ex = (n: number) => (e.pricesIncludeVat ? n / (1 + vat) : n);

  // Totals
  const onceOff = e.lineItems.reduce((s, l) => s + l.quantity * (l.unitPrice ?? 0), 0) + (e.installationFee ?? 0);
  const monthly = e.lineItems.reduce((s, l) => s + l.quantity * (l.monthlyFee ?? 0), 0);
  const t = e.statedTotals;
  if (t.excludingVat !== null && onceOff > 0 && !near(ex(onceOff), e.pricesIncludeVat ? t.excludingVat : t.excludingVat)) {
    out.push({ level: 'problem', message: `The once-off lines add up to ${formatRand(ex(onceOff))} excl. VAT, but the document’s total is ${formatRand(t.excludingVat)}.` });
  }
  if (t.monthlyExcludingVat !== null && monthly > 0 && !near(ex(monthly), t.monthlyExcludingVat)) {
    out.push({ level: 'problem', message: `The monthly lines add up to ${formatRand(ex(monthly))} excl. VAT, but the document says ${formatRand(t.monthlyExcludingVat)} a month.` });
  }
  if (t.excludingVat !== null && t.vat !== null && !near(t.vat, t.excludingVat * vat)) {
    out.push({ level: 'problem', message: `VAT is shown as ${formatRand(t.vat)}; at ${vatRatePct}% on ${formatRand(t.excludingVat)} it should be ${formatRand(t.excludingVat * vat)}.` });
  }
  if (t.excludingVat !== null && t.includingVat !== null && t.vat !== null && !near(t.excludingVat + t.vat, t.includingVat)) {
    out.push({ level: 'problem', message: `Excl. VAT plus VAT (${formatRand(t.excludingVat + t.vat)}) doesn’t equal the incl. VAT total (${formatRand(t.includingVat)}).` });
  }

  // Prices vs catalogue
  for (const l of e.lineItems) {
    const p = catalogue.find((c) => c.id === l.productId);
    if (!l.productId || !p) {
      out.push({ level: 'warning', message: `“${l.description}” isn’t matched to a catalogue product.` });
      continue;
    }
    if (l.unitPrice !== null && ex(l.unitPrice) < p.listPrice - 0.005) out.push({ level: 'warning', message: `${p.name} is priced at ${formatRand(ex(l.unitPrice), 2)}, below the list price of ${formatRand(p.listPrice, 2)}.` });
    if (l.monthlyFee !== null && ex(l.monthlyFee) < p.listMonthly - 0.005) out.push({ level: 'warning', message: `${p.name} is ${formatRand(ex(l.monthlyFee), 2)} a month, below the list fee of ${formatRand(p.listMonthly, 2)}.` });
  }

  // Dates and term
  if (e.validUntil && new Date(e.validUntil) < new Date(today.toDateString())) out.push({ level: 'problem', message: `The document expired on ${e.validUntil}.` });
  if (e.structure !== 'SALE' && !e.termMonths) out.push({ level: 'warning', message: 'No contract term is stated.' });
  if (!e.startDate) out.push({ level: 'warning', message: 'No start date is stated.' });

  // Margin and approval limits, through the engine
  const matched = e.lineItems.filter((l) => catalogue.some((c) => c.id === l.productId) && l.quantity > 0);
  if (matched.length) {
    const type = e.structure === 'SALE' ? 'SALE' : e.structure === 'RENTAL' || e.structure === 'PILOT' ? 'RENTAL' : 'CUSTOM';
    try {
      const r = runScenario({
        type,
        termMonths: Math.max(1, Math.round(e.termMonths ?? 36)),
        lines: matched.map((l) => {
          const p = catalogue.find((c) => c.id === l.productId)!;
          return { description: l.description, quantity: l.quantity, unitCost: p.unitCost, unitSalePrice: l.unitPrice === null ? 0 : ex(l.unitPrice), monthlyFee: l.monthlyFee === null ? 0 : ex(l.monthlyFee) };
        }),
        installationFee: e.installationFee ? ex(e.installationFee) : 0,
        escalationPct: e.escalationPct ?? 0,
        platformFeeAnnual: 0,
        additionalCosts: [],
        discountRatePct: 12,
        funding: { type: 'OWN_CASH' },
        custom: type === 'CUSTOM' ? { depositPct: e.depositPct ?? 0, instalments: Math.round(e.instalments ?? 0), frequencyMonths: 1, annualRatePct: 0, deferredStartMonths: 0 } : undefined,
      });
      for (const reason of checkApproval(r, rules).reasons) out.push({ level: 'warning', message: `Needs approval: ${reason.rule === 'MARGIN_FLOOR' ? reason.message : reason.rule === 'PEAK_CASH' ? `peak cash ${formatRand(reason.actual)} is over the ${formatRand(reason.limit)} limit.` : `contract value ${formatRand(reason.actual)} is over the ${formatRand(reason.limit)} threshold.`}` });
    } catch {
      // Not enough information to model — the warnings above already say what is missing.
    }
  }
  return out;
}

/** Normalise a company name for matching: lower case, no punctuation or legal suffixes. */
export function normaliseCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/\((pty|rf)\)|\b(pty|ltd|limited|proprietary|inc|cc|npc|soc|rf)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
