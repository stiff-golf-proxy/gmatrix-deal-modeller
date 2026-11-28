import { describe, expect, it } from 'vitest';
import { inputsNeeded, resolveFields, type AgreementContext } from './fields';

const ctx: AgreementContext = {
  customer: { name: 'Acme Mining (Pty) Ltd', registrationNo: '2011/004512/07', vatNo: null, address: '12 Shaft Road', contact: 'Thandi', email: null },
  reseller: null,
  deal: { reference: 'GM-2026-0002', version: 3, title: 'Depots' },
  scenario: { type: 'RENTAL', termMonths: 36, units: 120, monthlyTotal: 22680, installationFee: 25000, escalationPct: 6, hardwareTotal: 0, platformFeeAnnual: 0, deposit: 0, interestRatePct: 0, instalmentSchedule: null, paymentTerms: 'Monthly in arrears', productSchedule: [{ item: 'Tracker Pro', sku: 'GM-TRK-PRO', quantity: 120, unitPrice: null, monthlyFee: 189 }] },
  msaReference: null,
};

const fields = [
  { key: 'CustomerName', label: 'Customer name', type: 'text' as const, required: true },
  { key: 'CustomerVatNo', label: 'VAT number', type: 'text' as const, required: false },
  { key: 'SignatoryName', label: 'Signatory name', type: 'text' as const, required: true },
  { key: 'MonthlyFee', label: 'Monthly fee', type: 'money' as const, required: true },
  { key: 'ProductSchedule', label: 'Products', type: 'table' as const, required: true },
  { key: 'OwnershipClause', label: 'Ownership', type: 'boolean' as const, required: true },
  { key: 'MsaReference', label: 'MSA reference', type: 'text' as const, required: true },
  { key: 'Mystery', label: 'Unmapped field', type: 'text' as const, required: true },
];

describe('field mapping', () => {
  it('resolves values with their source and flags what is missing', () => {
    const r = Object.fromEntries(resolveFields(fields, {}, ctx, {}).map((f) => [f.key, f]));
    expect(r.CustomerName).toMatchObject({ value: 'Acme Mining (Pty) Ltd', source: 'Customer', missing: false });
    expect(r.CustomerVatNo).toMatchObject({ missing: false, source: null }); // optional and empty is fine
    expect(r.MonthlyFee).toMatchObject({ value: 22680, source: 'Deal' });
    expect(r.ProductSchedule!.source).toBe('Catalogue');
    expect(r.OwnershipClause).toMatchObject({ value: true, source: 'Default' });
    expect(r.SignatoryName).toMatchObject({ missing: true, needsInput: true });
    expect(r.MsaReference).toMatchObject({ missing: true }); // no MSA on record
    expect(r.Mystery).toMatchObject({ path: null, missing: true, needsInput: true });
  });
  it('user input fills gaps; an Admin field map overrides the default', () => {
    const r = Object.fromEntries(resolveFields(fields, { MonthlyFee: 'scenario.installationFee' }, ctx, { SignatoryName: 'T. Mokoena', Mystery: 'x' }).map((f) => [f.key, f]));
    expect(r.SignatoryName).toMatchObject({ value: 'T. Mokoena', source: 'You', missing: false });
    expect(r.MonthlyFee!.value).toBe(25000);
    expect(r.Mystery).toMatchObject({ missing: false, source: 'You' });
  });
  it('asks once for an input shared across the pack', () => {
    const a = resolveFields(fields, {}, ctx, {});
    const b = resolveFields([{ key: 'SignatoryName', label: 'Signatory name', type: 'text', required: true }], {}, ctx, {});
    expect(inputsNeeded([a, b]).filter((i) => i.key === 'SignatoryName')).toHaveLength(1);
  });
});
