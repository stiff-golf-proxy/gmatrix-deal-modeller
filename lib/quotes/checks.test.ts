import { describe, expect, it } from 'vitest';
import { normaliseCompany, sanityCheck, type CatalogueEntry } from './checks';
import type { Extraction } from './schema';

const catalogue: CatalogueEntry[] = [{ id: 'p1', name: 'Tracker Pro', unitCost: 1850, listPrice: 3200, listMonthly: 189 }];
const rules = { minGrossMarginPct: 35, maxPeakCash: null, tcvThreshold: null };

const base: Extraction = {
  documentType: 'PROPOSAL', documentTypeConfidence: 0.9, documentReference: 'Q-1', existingDealReference: null,
  customer: { name: 'Acme Mining (Pty) Ltd', nameConfidence: 0.95, registrationNo: null, vatNo: null, contactPerson: null, email: null, phone: null, address: null, isReseller: false },
  endUser: null,
  lineItems: [{ description: 'GM Tracker Pro', productId: 'p1', matchConfidence: 0.9, quantity: 100, unitPrice: null, monthlyFee: 189, recurring: true }],
  structure: 'RENTAL', structureConfidence: 0.9, pricesIncludeVat: false, termMonths: 36, termConfidence: 0.9, escalationPct: 6, installationFee: 20000, depositPct: null, instalments: null, paymentTerms: null,
  startDate: '2027-01-01', validUntil: '2027-01-31', statedTotals: { excludingVat: 20000, vat: 3000, includingVat: 23000, monthlyExcludingVat: 18900 },
  slaQuoted: false, personalDataProcessed: false, specialConditions: [], summary: '', missingForAgreement: [], concerns: [],
};
const today = new Date('2026-11-28');

describe('quote sense-checks', () => {
  it('a clean proposal raises nothing', () => {
    expect(sanityCheck(base, catalogue, rules, 15, today)).toEqual([]);
  });
  it('flags a VAT error and totals that do not add up', () => {
    const f = sanityCheck({ ...base, statedTotals: { excludingVat: 20000, vat: 2800, includingVat: 22800, monthlyExcludingVat: 19900 } }, catalogue, rules, 15, today).map((x) => x.message);
    expect(f.some((m) => m.startsWith('VAT is shown as'))).toBe(true);
    expect(f.some((m) => m.startsWith('The monthly lines add up to'))).toBe(true);
  });
  it('flags prices below list and a margin below the approval floor', () => {
    const f = sanityCheck({ ...base, lineItems: [{ ...base.lineItems[0]!, monthlyFee: 60 }], statedTotals: { ...base.statedTotals, monthlyExcludingVat: 6000 } }, catalogue, rules, 15, today).map((x) => x.message);
    expect(f.some((m) => m.includes('below the list fee'))).toBe(true);
    expect(f.some((m) => m.startsWith('Needs approval: Gross margin'))).toBe(true);
  });
  it('flags expiry, missing term and start date, and unmatched products', () => {
    const f = sanityCheck({ ...base, validUntil: '2026-10-31', termMonths: null, startDate: null, lineItems: [...base.lineItems, { description: 'Mystery box', productId: null, matchConfidence: 0.2, quantity: 1, unitPrice: 100, monthlyFee: null, recurring: false }], statedTotals: { excludingVat: null, vat: null, includingVat: null, monthlyExcludingVat: null } }, catalogue, rules, 15, today).map((x) => x.message);
    expect(f).toEqual(expect.arrayContaining(['The document expired on 2026-10-31.', 'No contract term is stated.', 'No start date is stated.', '“Mystery box” isn’t matched to a catalogue product.']));
  });
  it('handles prices quoted incl. VAT', () => {
    const f = sanityCheck({ ...base, pricesIncludeVat: true, lineItems: [{ ...base.lineItems[0]!, monthlyFee: 189 * 1.15 }], installationFee: 23000 }, catalogue, rules, 15, today);
    expect(f).toEqual([]);
  });
  it('normalises company names for matching', () => {
    expect(normaliseCompany('Acme Mining (Pty) Ltd')).toBe('acme mining');
    expect(normaliseCompany('ACME MINING PTY LTD.')).toBe('acme mining');
  });
});
