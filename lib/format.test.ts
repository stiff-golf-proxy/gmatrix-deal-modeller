import { describe, expect, it } from 'vitest';
import { formatMonths, formatPercent, formatRand, formatRandCompact } from './format';

const s = (x: string) => x.replace(/ /g, ' ').replace(/−/g, '-');

describe('ZAR formatting', () => {
  it('groups thousands with spaces', () => {
    expect(s(formatRand(1234567))).toBe('R 1 234 567');
    expect(s(formatRand(999))).toBe('R 999');
    expect(s(formatRand(1234.5, 2))).toBe('R 1 234.50');
  });
  it('rounds only for display and never shows -0', () => {
    expect(s(formatRand(-0.4))).toBe('R 0');
    expect(s(formatRand(-1500))).toBe('-R 1 500');
  });
  it('compact and percent', () => {
    expect(s(formatRandCompact(1_250_000))).toBe('R 1.3m');
    expect(s(formatRandCompact(340_000))).toBe('R 340k');
    expect(formatPercent(0.2456)).toBe('24.6%');
    expect(formatPercent(null)).toBe('n/a');
    expect(formatMonths(0)).toBe('Immediate');
    expect(formatMonths(null)).toBe('Not within term');
  });
});
