import { describe, expect, it } from 'vitest';
import { STANDARD_2026_06, tierIndex } from './pricelist';

describe('Standard price list 2026_06', () => {
  it('has a price for every tier', () => {
    for (const i of STANDARD_2026_06.devices.items) expect(i.prices).toHaveLength(STANDARD_2026_06.devices.tiers.length);
    for (const i of STANDARD_2026_06.subscriptions.items) expect(i.prices).toHaveLength(STANDARD_2026_06.subscriptions.tiers.length);
  });

  it('never gets dearer as volume rises', () => {
    for (const i of [...STANDARD_2026_06.devices.items, ...STANDARD_2026_06.subscriptions.items])
      i.prices.forEach((p, j) => j > 0 && expect(p).toBeLessThanOrEqual(i.prices[j - 1]!));
  });

  it('picks the tier for a quantity', () => {
    const d = STANDARD_2026_06.devices.tiers;
    expect(tierIndex(d, 1)).toBe(0);
    expect(tierIndex(d, 99)).toBe(0);
    expect(tierIndex(d, 100)).toBe(1);
    expect(tierIndex(d, 2_000)).toBe(2);
    expect(tierIndex(d, 50_000)).toBe(4);
    const s = STANDARD_2026_06.subscriptions.tiers;
    expect(tierIndex(s, 100)).toBe(0);
    expect(tierIndex(s, 101)).toBe(1);
    expect(tierIndex(s, 5_000)).toBe(1);
    expect(tierIndex(s, 5_001)).toBe(2);
  });
});
