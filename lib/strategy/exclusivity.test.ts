import { describe, expect, it } from 'vitest';
import { ALL_PRODUCTS, ALL_SECTORS, clashes, endDate, exclusivityInput, matrix, volumeCheck, WORLDWIDE, type Exclusivity } from './exclusivity';

const ex = (o: Partial<Exclusivity> & { id: string }): Exclusivity => ({
  holder: o.id,
  entityId: null,
  dealId: null,
  product: 'P1 Ultra',
  sector: 'Security',
  territory: 'ZA',
  status: 'PROPOSED',
  startDate: null,
  termMonths: null,
  fromMonth: null,
  unitLabel: null,
  minimums: [],
  triggers: [],
  carveOuts: null,
  notes: null,
  ...o,
});

describe('clashes', () => {
  it('flags the same product, sector and territory held by two parties', () => {
    const c = clashes([ex({ id: 'a', status: 'AGREED' }), ex({ id: 'b', status: 'AGREED', product: 'p1 ultra ' })]);
    expect(c).toEqual([{ a: 'a', b: 'b', severity: 'CONFLICT', product: 'P1 Ultra', sector: 'Security', territory: 'ZA' }]);
  });

  it('treats anything proposed as a potential clash and ignores lapsed ones', () => {
    expect(clashes([ex({ id: 'a', status: 'AGREED' }), ex({ id: 'b' })])[0]?.severity).toBe('POTENTIAL');
    expect(clashes([ex({ id: 'a' }), ex({ id: 'b', status: 'LAPSED' })])).toEqual([]);
  });

  it('applies wildcards and reports the narrower overlap', () => {
    const c = clashes([ex({ id: 'a', product: ALL_PRODUCTS, territory: WORLDWIDE }), ex({ id: 'b', sector: ALL_SECTORS })]);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ product: 'P1 Ultra', sector: 'Security', territory: 'ZA' });
  });

  it('needs every dimension and the dates to overlap', () => {
    expect(clashes([ex({ id: 'a' }), ex({ id: 'b', sector: 'Municipal' })])).toEqual([]);
    expect(clashes([ex({ id: 'a' }), ex({ id: 'b', territory: 'US' })])).toEqual([]);
    expect(clashes([ex({ id: 'a', startDate: '2027-01-01', termMonths: 12 }), ex({ id: 'b', startDate: '2028-01-01' })])).toEqual([]);
    expect(clashes([ex({ id: 'a', startDate: '2027-01-01', termMonths: 13 }), ex({ id: 'b', startDate: '2028-01-01' })])).toHaveLength(1);
  });

  it('does not flag two rights held by the same party', () => {
    expect(clashes([ex({ id: 'a', holder: 'Fidelity' }), ex({ id: 'b', holder: 'fidelity' })])).toEqual([]);
  });
});

describe('volumeCheck', () => {
  // aMadlozi: pilot of 5 in month 5, then 145 / 300 / 500 over contract years from month 7.
  const curve = Array.from({ length: 48 }, (_, i) => {
    const m = i + 1;
    if (m === 5) return 5;
    if (m >= 7 && m <= 18) return 145 / 12;
    if (m >= 19 && m <= 30) return 300 / 12;
    if (m >= 31 && m <= 42) return 500 / 12;
    return 0;
  });
  const minimums = [
    { year: 1, units: 150 },
    { year: 2, units: 300 },
    { year: 3, units: 500 },
  ];

  it('counts the pilot towards year 1 and meets each minimum', () => {
    const { years } = volumeCheck(curve, { fromMonth: 7, minimums, triggers: [] });
    expect(years.map((y) => [y.year, y.modelled, y.shortfall, y.partial])).toEqual([
      [1, 150, 0, false],
      [2, 300, 0, false],
      [3, 500, 0, false],
    ]);
  });

  it('shows a shortfall and a year that runs past the model', () => {
    const { years } = volumeCheck(curve.slice(0, 36), { fromMonth: 7, minimums: [...minimums, { year: 2, units: 400 }].slice(1), triggers: [] });
    expect(years[0]).toMatchObject({ year: 2, minimum: 300 });
    expect(years[1]).toMatchObject({ year: 2, minimum: 400, shortfall: 100 });
    expect(years[2]).toMatchObject({ year: 3, partial: true });
  });

  it('finds the month each cumulative threshold is reached', () => {
    const { triggers } = volumeCheck(curve, { fromMonth: 7, minimums: [], triggers: [{ units: 450, label: 'New PCB' }, { units: 5000, label: 'Never' }] });
    expect(triggers).toEqual([
      { units: 450, label: 'New PCB', month: 30 },
      { units: 5000, label: 'Never', month: null },
    ]);
  });
});

describe('matrix and input', () => {
  it('groups by product and sector, keeping worldwide rights in every territory', () => {
    const list = [ex({ id: 'a' }), ex({ id: 'b', sector: 'Municipal', territory: 'US' }), ex({ id: 'c', product: ALL_PRODUCTS, territory: WORLDWIDE })];
    const m = matrix(list, 'ZA');
    expect(m.products).toEqual([ALL_PRODUCTS, 'P1 Ultra']);
    expect(m.sectors).toEqual(['Security']);
    expect(m.cell('P1 Ultra', 'Security').map((e) => e.id)).toEqual(['a']);
  });

  it('works out the end date', () => {
    expect(endDate({ startDate: '2027-03-01', termMonths: 36 })).toBe('2030-03-01');
    expect(endDate({ startDate: null, termMonths: 36 })).toBeNull();
  });

  it('rejects duplicate contract years', () => {
    const base = { holder: 'Harambe', product: 'Sensor', sector: 'Municipal', territory: 'ZA', status: 'PROPOSED' as const, triggers: [] };
    expect(exclusivityInput.safeParse({ ...base, minimums: [{ year: 1, units: 10 }] }).success).toBe(true);
    expect(exclusivityInput.safeParse({ ...base, minimums: [{ year: 1, units: 10 }, { year: 1, units: 20 }] }).success).toBe(false);
  });
});
