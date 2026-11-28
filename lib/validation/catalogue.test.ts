import { describe, expect, it } from 'vitest';
import { customerSchema, fieldErrors, productHints, productSchema } from './catalogue';

const product = { sku: 'gm-trk-pro', name: 'Tracker Pro', description: '', aliases: 'Pro, GMT Pro, Pro', unitCost: 'R 1 850', defaultSalePrice: '3200', defaultMonthlyFee: '189.50', defaultPlatformFee: '300', active: true };

describe('product validation', () => {
  it('normalises SKU, aliases and rand amounts', () => {
    const p = productSchema.parse(product);
    expect(p.sku).toBe('GM-TRK-PRO');
    expect(p.aliases).toEqual(['Pro', 'GMT Pro']);
    expect(p.unitCost).toBe(1850);
    expect(p.defaultMonthlyFee).toBe(189.5);
    expect(p.description).toBeNull();
  });
  it('treats a blank amount as R 0', () => {
    expect(productSchema.parse({ ...product, defaultPlatformFee: '' }).defaultPlatformFee).toBe(0);
  });
  it('rejects negative or non-numeric amounts with a plain message', () => {
    const r = productSchema.safeParse({ ...product, unitCost: '-5' });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).unitCost).toMatch(/amount in rand/);
    expect(productSchema.safeParse({ ...product, sku: 'bad sku!' }).success).toBe(false);
  });
});

describe('customer validation', () => {
  const base = { companyName: 'Acme Mining', registrationNo: '', vatNo: '', contactPerson: '', email: '', phone: '', physicalAddress: '' };
  it('accepts a minimal customer and blanks become null', () => {
    const c = customerSchema.parse(base);
    expect(c.registrationNo).toBeNull();
    expect(c.email).toBeNull();
  });
  it('checks SA registration and VAT formats', () => {
    expect(customerSchema.safeParse({ ...base, registrationNo: '2011/004512/07', vatNo: '4120 256 789' }).success).toBe(true);
    const r = customerSchema.safeParse({ ...base, registrationNo: '2011-4512', vatNo: '123' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrors(r.error);
      expect(e.registrationNo).toMatch(/2011\/004512\/07/);
      expect(e.vatNo).toMatch(/start with 4/);
    }
  });
});

describe('product hints', () => {
  it('sale margin and rental payback', () => {
    expect(productHints({ unitCost: 1850, defaultSalePrice: 3200, defaultMonthlyFee: 189 })).toEqual({ saleMargin: (3200 - 1850) / 3200, rentalPaybackMonths: 10 });
    expect(productHints({ unitCost: 100, defaultSalePrice: 0, defaultMonthlyFee: 0 })).toEqual({ saleMargin: null, rentalPaybackMonths: null });
  });
});
