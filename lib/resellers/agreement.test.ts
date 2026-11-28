import { describe, expect, it } from 'vitest';
import { agreementState, expiryState, resellerAgreementFields } from './agreement';

const f = (key: string, required = true) => ({ key, label: key, type: 'text' as const, required });
const r = { registeredName: 'SecureLine Distribution (Pty) Ltd', tradingName: 'SecureLine', registrationNo: '2015/123456/07', vatNo: null, physicalAddress: '1 Main Rd', territory: 'Gauteng', exclusivity: false, creditTermsDays: 30, creditLimit: 250000, volumeTargetUnits: 600, annuityTargetMrr: 40000, agreementStart: '2026-01-01', agreementEnd: '2027-12-31', contacts: [{ name: 'Thandi M', role: 'Sales lead', isDirector: false }, { name: 'Johan V', role: 'Director', isDirector: true }], priceList: { name: '2026', hardwareDiscountPct: 15, items: [] } };

describe('reseller agreement fields', () => {
  it('fills from the record, prefers a director as signatory, and blocks only on missing required fields', () => {
    const out = resellerAgreementFields([f('CustomerName'), f('CustomerVatNo', false), f('SignatoryName'), f('SignatoryCapacity'), f('Territory'), f('PriceList'), f('CreditTerms'), f('Mystery')], r);
    const by = Object.fromEntries(out.map((x) => [x.key, x]));
    expect(by.SignatoryName!.value).toBe('Johan V');
    expect(by.CustomerVatNo!.missing).toBe(false);
    expect(by.PriceList!.value).toEqual([{ item: 'All catalogue hardware', discountOffListPct: 15 }]);
    expect(out.filter((x) => x.missing).map((x) => x.key)).toEqual(['Mystery']);
  });
});

describe('dates', () => {
  const today = new Date('2026-11-28T00:00:00Z');
  it('renewal due 90 days out', () => {
    expect(agreementState(new Date('2027-02-01'), today)).toBe('renewal_due');
    expect(agreementState(new Date('2027-06-01'), today)).toBe('active');
    expect(agreementState(new Date('2026-11-01'), today)).toBe('expired');
  });
  it('document reminders at 60 and 30 days', () => {
    expect(expiryState(new Date('2027-01-20'), today)).toBe('due_60');
    expect(expiryState(new Date('2026-12-20'), today)).toBe('due_30');
    expect(expiryState(new Date('2027-06-01'), today)).toBe('ok');
  });
});
