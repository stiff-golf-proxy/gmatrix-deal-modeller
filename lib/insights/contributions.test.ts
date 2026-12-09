import { describe, expect, it } from 'vitest';
import { allocationSchema, describeAllocation, parseAllocation, segmentTree, type Segment } from '@/lib/strategy/segments';
import { contributions, INTERNATIONAL, NOT_ALLOCATED, NOT_ITEMISED, OTHER, productShares, type ContributionDeal } from './contributions';

const seg = (id: string, name: string, parentId: string | null = null, sortOrder = 0, archived = false): Segment => ({ id, name, parentId, sortOrder, archived, description: null });
const segments = [seg('gov', 'Infrastructure Security — Government', null, 0), seg('tel', 'Telcos', null, 3), seg('trk', 'Tracking', null, 5), seg('tel-tower', 'Tower batteries', 'tel', 0), seg('old', 'Old pillar', null, 9, true)];
const pillars = segmentTree(segments);

const deal = (id: string, over: Partial<ContributionDeal> = {}): ContributionDeal => ({ id, reference: id, title: id, tcv: 100, weighted: 50, channelKey: 'direct', channelLabel: 'Direct', allocation: null, products: [], ...over });

describe('segments', () => {
  it('builds pillars with sub-sets in order and hides archived ones', () => {
    expect(pillars.map((p) => p.id)).toEqual(['gov', 'tel', 'trk']);
    expect(pillars[1]!.subsets.map((s) => s.id)).toEqual(['tel-tower']);
    expect(segmentTree(segments, true).map((p) => p.id)).toContain('old');
  });

  it('validates allocations: at most 100%, each key once', () => {
    expect(allocationSchema.safeParse({ scope: 'REGIONAL', lines: [{ key: 'tel', pct: 60 }, { key: 'trk', pct: 40 }] }).success).toBe(true);
    expect(allocationSchema.safeParse({ scope: 'REGIONAL', lines: [{ key: 'tel', pct: 60 }, { key: 'trk', pct: 50 }] }).success).toBe(false);
    expect(allocationSchema.safeParse({ scope: 'REGIONAL', lines: [{ key: 'tel', pct: 10 }, { key: 'tel', pct: 10 }] }).success).toBe(false);
    expect(parseAllocation({ scope: 'REGIONAL', lines: [{ key: 'tel', pct: 0 }] })!.lines).toEqual([]);
    const names: Record<string, string> = { tel: 'Telcos', trk: 'Tracking' };
    expect(describeAllocation(parseAllocation({ scope: 'REGIONAL', lines: [{ key: 'trk', pct: 30 }, { key: 'tel', pct: 50 }] }), (k) => names[k]!)).toBe('Regional: Telcos 50% · Tracking 30% · 20% not allocated');
  });
});

describe('pipeline contributions', () => {
  it('by channel: direct and each reseller, largest first, weighted or not', () => {
    const r = contributions([deal('a'), deal('b', { channelKey: 'r1', channelLabel: 'Sparq', tcv: 300, weighted: 30 })], 'channel', { weighted: false });
    expect(r.parts.map((p) => [p.label, p.value])).toEqual([
      ['Sparq', 300],
      ['Direct', 100],
    ]);
    expect(contributions([deal('a'), deal('b', { channelKey: 'r1', channelLabel: 'Sparq', weighted: 30 })], 'channel', { weighted: true }).total).toBe(80);
  });

  it('by pillar: sub-sets roll up into their pillar, international is one part, the rest is not allocated', () => {
    const deals = [
      deal('a', { allocation: { scope: 'REGIONAL', lines: [{ key: 'tel-tower', pct: 60 }, { key: 'gov', pct: 40 }] } }),
      deal('b', { allocation: { scope: 'INTERNATIONAL', lines: [{ key: 'KE', pct: 100 }] } }),
      deal('c', { allocation: { scope: 'REGIONAL', lines: [{ key: 'trk', pct: 50 }] } }),
      deal('d'),
    ];
    const r = contributions(deals, 'pillar', { weighted: false, pillars, countryName: (c) => (c === 'KE' ? 'Kenya' : c) });
    expect(r.parts.map((p) => [p.key, p.value])).toEqual([
      ['gov', 40],
      ['tel', 60],
      ['trk', 50],
      [INTERNATIONAL, 100],
      [NOT_ALLOCATED, 150],
    ]);
    expect(r.parts[1]!.children).toEqual([{ key: 'tel-tower', label: 'Tower batteries', value: 60 }]);
    expect(r.parts[3]!.children[0]!.label).toBe('Kenya');
    expect(r.total).toBe(400);
  });

  it('by product: split by line revenue; deals without lines are not itemised', () => {
    const products = productShares(
      [
        { productId: 'p1', productName: 'BTT2', description: 'x', quantity: 10, unitSalePrice: 100, monthlyFee: 0 },
        { productId: 'p2', productName: 'Gateway', description: 'y', quantity: 1, unitSalePrice: 0, monthlyFee: 25 },
      ],
      12,
    );
    expect(products.map((p) => [p.label, p.share])).toEqual([
      ['BTT2', 1000 / 1300],
      ['Gateway', 300 / 1300],
    ]);
    const r = contributions([deal('a', { products }), deal('b')], 'product', { weighted: false });
    expect(r.parts.at(-1)!.key).toBe(NOT_ITEMISED);
    expect(r.parts[0]!.value).toBeCloseTo((100 * 1000) / 1300, 6);
  });

  it('folds beyond seven named parts into Other', () => {
    const deals = Array.from({ length: 9 }, (_, i) => deal(`d${i}`, { channelKey: `r${i}`, channelLabel: `R${i}`, tcv: 100 - i }));
    const r = contributions(deals, 'channel', { weighted: false });
    expect(r.parts).toHaveLength(7);
    expect(r.parts.at(-1)!.key).toBe(OTHER);
    expect(r.parts.at(-1)!.value).toBe(94 + 93 + 92);
    expect(r.parts.at(-1)!.deals).toBe(3);
  });
});
