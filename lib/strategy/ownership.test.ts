import { describe, expect, it } from 'vitest';
import { layers, relatedParties, STARTING_STRUCTURE, structureProblems, ultimateOwners, UNALLOCATED, type Entity, type Holding } from './ownership';

const start = () => {
  const entities: Entity[] = STARTING_STRUCTURE.entities.map(({ key, ...e }) => ({ id: key, ...e }));
  const holdings: Holding[] = STARTING_STRUCTURE.holdings.map((h) => ({ holderId: h.holder, heldId: h.held, pct: h.pct, status: h.status }));
  return { entities, holdings };
};

describe('ownership', () => {
  it('looks through a holding company to its owners', () => {
    const entities: Entity[] = ['top', 'mid', 'jv', 'partner'].map((id) => ({ id, name: id, kind: 'COMPANY', jurisdiction: 'ZA', status: 'EXISTING', role: null, notes: null }));
    const holdings: Holding[] = [
      { holderId: 'top', heldId: 'mid', pct: 50, status: 'EXISTING' },
      { holderId: 'mid', heldId: 'jv', pct: 50, status: 'EXISTING' },
      { holderId: 'partner', heldId: 'jv', pct: 50, status: 'EXISTING' },
    ];
    const u = ultimateOwners('jv', entities, holdings);
    expect(u.find((s) => s.ownerId === 'partner')?.pct).toBe(50);
    expect(u.find((s) => s.ownerId === 'top')?.pct).toBe(25);
    expect(u.find((s) => s.ownerId === 'top')?.paths).toEqual([['top', 'mid']]);
    expect(u.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(100);
  });

  it('starts without the Fidelity and Harambe JVs', () => {
    const { entities } = start();
    expect(entities.some((e) => /fidelity|harambe/i.test(e.name))).toBe(false);
  });

  it('can leave proposed links out', () => {
    const { entities, holdings } = start();
    const u = ultimateOwners('mauritius', entities, holdings, { includeProposed: false });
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

  it('flags GGG across G-Matrix and crAIg', () => {
    const { entities, holdings } = start();
    const groups = relatedParties(entities, holdings);
    const ggg = groups.find((g) => g.ownerId === 'ggg')!;
    expect(ggg.stakes.map((s) => s.id).sort()).toEqual(['craig', 'gmatrix']);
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
    expect(row('gasson-trust')).toBeLessThan(row('mauritius'));
    expect(rows.flat()).toHaveLength(entities.length);
  });
});
