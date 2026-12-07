import { describe, expect, it } from 'vitest';
import { layers, relatedParties, STARTING_STRUCTURE, structureProblems, ultimateOwners, UNALLOCATED, type Entity, type Holding } from './ownership';

const start = () => {
  const entities: Entity[] = STARTING_STRUCTURE.entities.map(({ key, ...e }) => ({ id: key, ...e }));
  const holdings: Holding[] = STARTING_STRUCTURE.holdings.map((h) => ({ holderId: h.holder, heldId: h.held, pct: h.pct, status: h.status }));
  return { entities, holdings };
};

describe('ownership', () => {
  it('looks through G-Matrix into the JV', () => {
    const { entities, holdings } = start();
    const u = ultimateOwners('fidelity-jv', entities, holdings);
    expect(u.find((s) => s.ownerId === 'fidelity')?.pct).toBe(50);
    expect(u.find((s) => s.ownerId === 'ggg')?.pct).toBe(25);
    // V-Matrix is the top of its chain (its owners aren't in the SHA), so it shows at 25%.
    expect(u.find((s) => s.ownerId === 'vmatrix')?.pct).toBe(25);
    expect(u.find((s) => s.ownerId === 'ggg')?.paths).toEqual([['Gerber Goldschmidt Group (SA)', 'G Matrix Systems']]);
    expect(u.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(100);
  });

  it('can leave proposed links out', () => {
    const { entities, holdings } = start();
    const u = ultimateOwners('fidelity-jv', entities, holdings, { includeProposed: false });
    expect(u).toEqual([{ ownerId: UNALLOCATED, pct: 100, proposed: false, paths: [] }]);
  });

  it('records G Matrix Systems as 50/50 V-Matrix and GGG, per the SHA', () => {
    const { entities, holdings } = start();
    const owners = holdings.filter((h) => h.heldId === 'gmatrix').map((h) => [h.holderId, h.pct, h.status]);
    expect(owners).toEqual([['vmatrix', 50, 'EXISTING'], ['ggg', 50, 'EXISTING']]);
    expect(structureProblems(entities, holdings)).toEqual([]);
    const trust = entities.find((e) => e.id === 'gasson-trust')!;
    expect([trust.jurisdiction, trust.status]).toEqual(['MU', 'PROPOSED']);
  });

  it('flags GGG across G-Matrix, crAIg and the JVs', () => {
    const { entities, holdings } = start();
    const groups = relatedParties(entities, holdings);
    const ggg = groups.find((g) => g.ownerId === 'ggg')!;
    expect(ggg.stakes.map((s) => s.id).sort()).toEqual(['craig', 'fidelity-jv', 'gmatrix', 'harambe-jv']);
  });

  it('reports over-allocation and cycles', () => {
    const entities: Entity[] = ['a', 'b'].map((id) => ({ id, name: id.toUpperCase(), kind: 'COMPANY', jurisdiction: 'ZA', status: 'EXISTING', role: null, notes: null }));
    expect(structureProblems(entities, [{ holderId: 'a', heldId: 'b', pct: 60, status: 'EXISTING' }, { holderId: 'b', heldId: 'b', pct: 50, status: 'EXISTING' }])).toEqual(expect.arrayContaining(['B is 110% owned — more than 100%.', 'B can’t own itself.']));
    expect(structureProblems(entities, [{ holderId: 'a', heldId: 'b', pct: 50, status: 'EXISTING' }, { holderId: 'b', heldId: 'a', pct: 50, status: 'EXISTING' }]).some((p) => p.includes('circle'))).toBe(true);
  });

  it('puts owners above what they own', () => {
    const { entities, holdings } = start();
    const rows = layers(entities, holdings);
    const row = (id: string) => rows.findIndex((r) => r.includes(id));
    expect(row('ggg')).toBeLessThan(row('gmatrix'));
    expect(row('gmatrix')).toBeLessThan(row('fidelity-jv'));
    expect(rows.flat()).toHaveLength(entities.length);
  });
});
