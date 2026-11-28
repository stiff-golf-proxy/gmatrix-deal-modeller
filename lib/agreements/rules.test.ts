import { describe, expect, it } from 'vitest';
import { describeConditions, selectAgreements, type DealFacts, type Rule } from './rules';

// The brief's example rules (§3.1).
const rules: Rule[] = [
  { id: 'pilot', priority: 10, description: '', conditions: [{ field: 'structure', op: 'eq', value: 'PILOT' }], templateIds: ['pilot'], mode: 'replace', active: true },
  { id: 'rental-new', priority: 20, description: '', conditions: [{ field: 'structure', op: 'eq', value: 'RENTAL' }, { field: 'hasSignedMsa', op: 'eq', value: false }], templateIds: ['msa', 'order'], mode: 'include', active: true },
  { id: 'rental-repeat', priority: 30, description: '', conditions: [{ field: 'structure', op: 'eq', value: 'RENTAL' }, { field: 'hasSignedMsa', op: 'eq', value: true }], templateIds: ['order'], mode: 'include', active: true },
  { id: 'reseller', priority: 50, description: '', conditions: [{ field: 'channel', op: 'eq', value: 'RESELLER' }, { field: 'hasSignedResellerAgreement', op: 'eq', value: false }], templateIds: ['reseller'], mode: 'include', active: true },
  { id: 'sla', priority: 60, description: '', conditions: [{ field: 'features', op: 'includes', value: 'SLA' }], templateIds: ['sla'], mode: 'include', active: true },
  { id: 'popia', priority: 70, description: '', conditions: [{ field: 'features', op: 'includes', value: 'PERSONAL_DATA' }], templateIds: ['popia'], mode: 'include', active: true },
  { id: 'big', priority: 80, description: '', conditions: [{ field: 'dealValue', op: 'gte', value: 1_000_000 }], templateIds: ['sla'], mode: 'include', active: false },
];

const facts = (over: Partial<DealFacts> = {}): DealFacts => ({ structure: 'RENTAL', channel: 'DIRECT', customerType: 'COMPANY', hasSignedMsa: false, hasSignedResellerAgreement: false, dealValue: 500_000, termMonths: 36, products: ['GM-TRK-PRO'], features: [], ...over });

describe('agreement selection', () => {
  it('new rental customer: MSA + order schedule', () => {
    expect(selectAgreements(facts(), rules).agreements.map((a) => a.templateId)).toEqual(['msa', 'order']);
  });
  it('repeat rental customer with a signed MSA: order schedule only', () => {
    expect(selectAgreements(facts({ hasSignedMsa: true }), rules).agreements.map((a) => a.templateId)).toEqual(['order']);
  });
  it('adds SLA and POPIA addenda for special features, reseller agreement for the channel', () => {
    const s = selectAgreements(facts({ channel: 'RESELLER', features: ['SLA', 'PERSONAL_DATA'] }), rules);
    expect(s.agreements.map((a) => a.templateId)).toEqual(['msa', 'order', 'reseller', 'sla', 'popia']);
  });
  it('a pilot replaces everything else', () => {
    expect(selectAgreements(facts({ structure: 'PILOT', features: ['SLA'] }), rules).agreements.map((a) => a.templateId)).toEqual(['pilot']);
  });
  it('inactive rules never apply; uncovered deals are flagged', () => {
    expect(selectAgreements(facts({ dealValue: 5_000_000, hasSignedMsa: true }), rules).agreements.map((a) => a.templateId)).toEqual(['order']);
    const s = selectAgreements(facts({ structure: 'SALE' }), rules);
    expect(s.uncovered).toBe(true);
    expect(s.agreements).toEqual([]);
  });
  it('explains each agreement in plain language', () => {
    const s = selectAgreements(facts(), rules, (id) => ({ msa: 'Master Services Agreement', order: 'Rental Order Schedule' })[id] ?? id);
    expect(s.agreements[0]!.reason).toBe('Master Services Agreement — because structure is rental and the customer has no signed MSA.');
    expect(describeConditions([{ field: 'dealValue', op: 'gte', value: 1000000 }])).toBe('deal value is at least 1000000');
  });
});
