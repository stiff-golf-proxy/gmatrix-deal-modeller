import { describe, expect, it } from 'vitest';
import { productSchema } from '@/lib/validation/catalogue';
import { priceListProducts, skuFor } from './catalogue';
import { STANDARD_2026_06 } from './pricelist';

describe('price list → catalogue', () => {
  const rows = priceListProducts(STANDARD_2026_06);

  it('covers every line on the list once', () => {
    const l = STANDARD_2026_06;
    expect(rows).toHaveLength(l.devices.items.length + l.baseStations.items.length + l.subscriptions.items.length + l.subscriptions.flat.length);
    expect(new Set(rows.map((r) => r.sku)).size).toBe(rows.length);
  });

  it('passes the catalogue form validation', () => {
    for (const r of rows) {
      const parsed = productSchema.safeParse({ ...r, aliases: r.aliases.join(', '), unitCost: String(r.unitCost), defaultSalePrice: String(r.defaultSalePrice), defaultMonthlyFee: String(r.defaultMonthlyFee), defaultPlatformFee: String(r.defaultPlatformFee), active: true });
      expect(parsed.success, r.sku).toBe(true);
    }
  });

  it('uses list prices', () => {
    const p1u = rows.find((r) => r.sku === 'P1-ULTRA')!;
    expect(p1u.defaultSalePrice).toBe(1497.99);
    expect(p1u.name).toBe('Smarter Button');
    const sf = rows.find((r) => r.sku === 'SF-INTERMEDIATE')!;
    expect(sf.defaultSalePrice).toBe(0);
    expect(sf.defaultMonthlyFee).toBe(33.46);
  });

  it('makes valid SKUs', () => {
    expect(skuFor('P1 Ultra')).toBe('P1-ULTRA');
    expect(skuFor('Mini BS (refurb.)')).toBe('MINI-BS-REFURB');
  });
});
