import { z } from 'zod';

/** Group structure maths: look-through ownership, gaps, related parties and chart layout. */

export const ENTITY_KINDS = { COMPANY: 'Company', JV: 'Joint venture', TRUST: 'Trust', PARTNER: 'Outside party', PERSON: 'Person' } as const;
export type EntityKind = keyof typeof ENTITY_KINDS;
export const STATUSES = { EXISTING: 'In place', PROPOSED: 'Proposed' } as const;
export type StructureStatus = keyof typeof STATUSES;
export const JURISDICTIONS: Record<string, string> = { ZA: 'South Africa', MU: 'Mauritius', US: 'United States', GB: 'United Kingdom', OTHER: 'Other' };

export interface Entity {
  id: string;
  name: string;
  kind: EntityKind;
  jurisdiction: string;
  status: StructureStatus;
  role: string | null;
  notes: string | null;
}

export interface Holding {
  id?: string;
  holderId: string;
  heldId: string;
  pct: number;
  status: StructureStatus;
  note?: string | null;
}

/** Stands in for shares nobody has recorded yet, so look-through totals stay at 100%. */
export const UNALLOCATED = '__unallocated__';

export const holdingInput = z.object({
  holderId: z.string().min(1),
  pct: z.number().gt(0, 'A shareholding must be more than 0%.').max(100, 'A shareholding can’t be more than 100%.'),
  status: z.enum(['EXISTING', 'PROPOSED']),
  note: z.string().trim().max(200).optional().nullable(),
});

export const entityInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, 'Enter a name.').max(120),
  kind: z.enum(Object.keys(ENTITY_KINDS) as [EntityKind, ...EntityKind[]]),
  jurisdiction: z.string().trim().min(2).max(10),
  status: z.enum(['EXISTING', 'PROPOSED']),
  role: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  owners: z.array(holdingInput).max(20),
});
export type EntityInput = z.infer<typeof entityInput>;

const round = (n: number) => Math.round(n * 1e4) / 1e4;

/** Problems a user should fix before trusting the numbers. */
export function structureProblems(entities: Entity[], holdings: Holding[], heldId?: string): string[] {
  const byId = new Map(entities.map((e) => [e.id, e]));
  const out: string[] = [];
  for (const e of entities) {
    if (heldId && e.id !== heldId) continue;
    const owners = holdings.filter((h) => h.heldId === e.id);
    const total = round(owners.reduce((s, h) => s + h.pct, 0));
    if (total > 100) out.push(`${e.name} is ${total}% owned — more than 100%.`);
    if (owners.some((h) => h.holderId === e.id)) out.push(`${e.name} can’t own itself.`);
    const seen = new Set<string>();
    for (const h of owners) {
      if (seen.has(h.holderId)) out.push(`${byId.get(h.holderId)?.name ?? 'An owner'} is listed twice as an owner of ${e.name}.`);
      seen.add(h.holderId);
    }
  }
  if (findCycle(entities, holdings)) out.push('The structure goes round in a circle: a company ends up owning itself through others.');
  return out;
}

function findCycle(entities: Entity[], holdings: Holding[]): boolean {
  const owners = new Map<string, string[]>();
  for (const h of holdings) owners.set(h.heldId, [...(owners.get(h.heldId) ?? []), h.holderId]);
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    for (const o of owners.get(id) ?? []) if (visit(o)) return true;
    state.set(id, 2);
    return false;
  };
  return entities.some((e) => visit(e.id));
}

export interface UltimateShare {
  /** An entity with no recorded owners, or UNALLOCATED. */
  ownerId: string;
  pct: number;
  /** True when any link on the way is only proposed. */
  proposed: boolean;
  /** Names along the way, top first, e.g. ["GGG", "G-Matrix Systems"]. */
  paths: string[][];
}

/**
 * Who ultimately owns an entity, multiplying shareholdings down every chain. Shares nobody has
 * recorded are attributed to UNALLOCATED. With `includeProposed: false`, proposed links are ignored.
 */
export function ultimateOwners(id: string, entities: Entity[], holdings: Holding[], opts: { includeProposed?: boolean } = {}): UltimateShare[] {
  const includeProposed = opts.includeProposed ?? true;
  const live = holdings.filter((h) => includeProposed || h.status === 'EXISTING');
  const names = new Map(entities.map((e) => [e.id, e.name]));
  const acc = new Map<string, UltimateShare>();
  const add = (ownerId: string, pct: number, proposed: boolean, path: string[]) => {
    const cur = acc.get(ownerId) ?? { ownerId, pct: 0, proposed: false, paths: [] };
    cur.pct += pct;
    cur.proposed = cur.proposed || proposed;
    if (path.length) cur.paths.push(path);
    acc.set(ownerId, cur);
  };
  const walk = (cur: string, factor: number, proposed: boolean, path: string[], seen: Set<string>) => {
    const owners = live.filter((h) => h.heldId === cur);
    if (owners.length === 0 && cur !== id) return add(cur, factor * 100, proposed, path);
    let covered = 0;
    for (const h of owners) {
      if (seen.has(h.holderId)) continue; // cycle guard: structureProblems reports it
      covered += h.pct;
      walk(h.holderId, (factor * h.pct) / 100, proposed || h.status === 'PROPOSED', [names.get(h.holderId) ?? '?', ...path], new Set([...seen, h.holderId]));
    }
    const gap = Math.max(0, 100 - covered);
    if (gap > 1e-9) add(UNALLOCATED, factor * gap, proposed, cur === id ? [] : path);
  };
  walk(id, 1, false, [], new Set([id]));
  return [...acc.values()].map((s) => ({ ...s, pct: round(s.pct) })).sort((a, b) => b.pct - a.pct);
}

export interface RelatedGroup {
  ownerId: string;
  /** Entities this owner holds a significant stake in, with its look-through %. */
  stakes: { id: string; pct: number }[];
}

/**
 * Owners at the top of the structure with a significant stake (default 20% or more, look-through)
 * in two or more entities: dealings between those entities are related-party dealings.
 */
export function relatedParties(entities: Entity[], holdings: Holding[], threshold = 20): RelatedGroup[] {
  const groups = new Map<string, { id: string; pct: number }[]>();
  for (const e of entities) {
    for (const u of ultimateOwners(e.id, entities, holdings)) {
      if (u.ownerId === UNALLOCATED || u.pct < threshold) continue;
      groups.set(u.ownerId, [...(groups.get(u.ownerId) ?? []), { id: e.id, pct: u.pct }]);
    }
  }
  return [...groups.entries()]
    .filter(([, s]) => s.length >= 2)
    .map(([ownerId, stakes]) => ({ ownerId, stakes: stakes.sort((a, b) => b.pct - a.pct) }))
    .sort((a, b) => b.stakes.length - a.stakes.length);
}

/** Row for each entity in the chart: owners sit above what they own. */
export function layers(entities: Entity[], holdings: Holding[]): string[][] {
  const ids = new Set(entities.map((e) => e.id));
  const links = holdings.filter((h) => ids.has(h.holderId) && ids.has(h.heldId) && h.holderId !== h.heldId);
  const owners = new Map<string, string[]>();
  const owned = new Map<string, string[]>();
  for (const h of links) {
    owners.set(h.heldId, [...(owners.get(h.heldId) ?? []), h.holderId]);
    owned.set(h.holderId, [...(owned.get(h.holderId) ?? []), h.heldId]);
  }
  const depth = new Map<string, number>();
  const level = (id: string, seen: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!;
    const os = (owners.get(id) ?? []).filter((o) => !seen.has(o));
    const d = os.length ? 1 + Math.max(...os.map((o) => level(o, new Set([...seen, o])))) : 0;
    depth.set(id, d);
    return d;
  };
  for (const e of entities) level(e.id, new Set([e.id]));
  // Pull owners that nothing owns down to just above the first thing they own (e.g. a JV partner
  // sits next to G-Matrix, not in the top row), so their lines don't cut across other boxes.
  for (let pass = 0; pass < entities.length; pass++) {
    let moved = false;
    for (const e of entities) {
      const kids = owned.get(e.id) ?? [];
      if ((owners.get(e.id) ?? []).length || !kids.length) continue;
      const target = Math.min(...kids.map((k) => depth.get(k)!)) - 1;
      if (target > depth.get(e.id)!) {
        depth.set(e.id, target);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const rows: string[][] = [];
  for (const e of entities) (rows[depth.get(e.id)!] ??= []).push(e.id);
  const out = rows.filter(Boolean);
  // Order each row by the average position of its neighbours above and below, sweeping down and
  // up a few times, to keep lines from crossing.
  const position = () => {
    const pos = new Map<string, number>();
    out.forEach((row) => row.forEach((id, i) => pos.set(id, (i + 0.5) / row.length)));
    return pos;
  };
  const sweep = (r: number, neighbours: Map<string, string[]>) => {
    const pos = position();
    const score = (id: string) => {
      const ns = (neighbours.get(id) ?? []).filter((n) => pos.has(n));
      return ns.length ? ns.reduce((s, n) => s + pos.get(n)!, 0) / ns.length : pos.get(id)!;
    };
    out[r]!.sort((a, b) => score(a) - score(b));
  };
  for (let i = 0; i < 4; i++) {
    for (let r = 1; r < out.length; r++) sweep(r, owners);
    for (let r = out.length - 2; r >= 0; r--) sweep(r, owned);
  }
  return out;
}

/** The structure as discussed on 7 Dec 2026. Unknown holders are left unallocated, not guessed. */
/** Where the SA structure comes from, shown next to it. */
export const STRUCTURE_SOURCE = 'G Matrix Systems shareholders agreement, execution version 6, signed 1 December 2026';

export const STARTING_STRUCTURE: { entities: (Omit<Entity, 'id'> & { key: string })[]; holdings: { holder: string; held: string; pct: number; status: StructureStatus; note?: string }[] } = {
  entities: [
    {
      key: 'ggg',
      name: 'Gerber Goldschmidt Group (SA)',
      kind: 'COMPANY',
      jurisdiction: 'ZA',
      status: 'EXISTING',
      role: '50% shareholder in G Matrix Systems (bought from Zenzisa 31); 65% of crAIg',
      notes: 'Gerber Goldschmidt Group (SA) (Pty) Ltd, 1966/011255/07. Bought Zenzisa 31 (Pty) Ltd’s 500 shares and loan account (R3,137,230.79 at 29 Nov 2026) from Graham Crooks under the SPA. Appoints one G-Matrix director (Stuart Harris). The SHA (cl 10.5.1) records its other investments as outside the restraint: Geotab, Sanji Electronics, IOTactics and Trans Africa International Telecommunications (EMCOM); GGG is a minority shareholder in Geotab, Sanji and EMCOM.',
    },
    {
      key: 'vmatrix',
      name: 'V-Matrix Systems',
      kind: 'COMPANY',
      jurisdiction: 'ZA',
      status: 'EXISTING',
      role: 'Gary and Valerie Gasson’s company; 50% shareholder in G Matrix Systems',
      notes: 'V-Matrix Systems (Pty) Ltd, 2018/568580/07. Who owns V-Matrix isn’t in the SHA. Appoints one G-Matrix director (Gary Gasson, CEO). Loan account R1,178,657.46 at 29 Nov 2026. A consulting agreement (3 years, then 6 months’ notice) covers Gary’s and Valerie’s fees. The SHA (cl 10.5.2) records V-Matrix and Gary Gasson as invested in Odex, PulseVault and Gideon Tech, and lets them build products for markets G-Matrix doesn’t serve, provided no G-Matrix IP is used. G-Matrix owes V-Matrix R709,000 in consulting fees (30 Nov 2026), paid ahead of shareholder loans.',
    },
    {
      key: 'gmatrix',
      name: 'G Matrix Systems',
      kind: 'COMPANY',
      jurisdiction: 'ZA',
      status: 'EXISTING',
      role: 'Operating company: products, platform, supply. Holds the JV shares.',
      notes: 'G Matrix Systems (Pty) Ltd, 2013/126413/07; 1,000 shares, 500 each. Before the sale the other 50% was Zenzisa 31 (Graham Crooks), which had a casting vote; the amended MOI removes it and needs both shareholders for a quorum. Each 50% holder appoints one director; the chair has no casting vote, so deadlocks go to negotiation and AFSA mediation. Restraint covers South Africa only, for 24 months after exit. Forming or buying a subsidiary (the JV IP Cos) and material foreign-exchange exposure are reserved matters under the Approvals Framework (Annexure A).',
    },
    {
      key: 'craig',
      name: 'crAIg (IOTactics)',
      kind: 'COMPANY',
      jurisdiction: 'ZA',
      status: 'EXISTING',
      role: 'AI product built by IOTactics; to be bundled into the reseller pitch',
      notes: 'Independent of G-Matrix. GGG holds 50% of G-Matrix and 65% of crAIg, so bundling is a related-party arrangement. The other 35% isn’t recorded yet.',
    },
    {
      key: 'gasson-trust',
      name: 'Gasson Family Trust (Mauritius)',
      kind: 'TRUST',
      jurisdiction: 'MU',
      status: 'PROPOSED',
      role: 'New Mauritius trust for Gary Gasson and his family',
      notes: 'To be established. Holds Gary’s 50% of the new Mauritius company.',
    },
    {
      key: 'mauritius',
      name: 'G-Matrix Mauritius (new company)',
      kind: 'COMPANY',
      jurisdiction: 'MU',
      status: 'PROPOSED',
      role: 'Offshore vehicle for international markets',
      notes: 'A new company, not a subsidiary of G Matrix Systems. Still to decide what sits outside South Africa (international rights only, or core IP) and who holds the other 50%. The SHA restraint covers South Africa only, but G-Matrix IP can’t be used outside the company without its agreement.',
    },
    { key: 'fidelity', name: 'Fidelity ADT', kind: 'PARTNER', jurisdiction: 'ZA', status: 'EXISTING', role: 'JV partner: panic buttons', notes: null },
    { key: 'harambe', name: 'Harambe', kind: 'PARTNER', jurisdiction: 'ZA', status: 'EXISTING', role: 'JV partner: underground sensor (separate from Prodigy Digital)', notes: null },
    {
      key: 'fidelity-jv',
      name: 'Fidelity JV IP Co',
      kind: 'JV',
      jurisdiction: 'ZA',
      status: 'PROPOSED',
      role: 'Owns the co-branded P1 Ultra IP; exclusivity and long-term supply from G-Matrix',
      notes: 'Exclusivity scope still to check against the Bidvest Protea Coin (Pecanwood) deal. Needs both G-Matrix shareholders to approve (reserved matter: forming a subsidiary).',
    },
    {
      key: 'harambe-jv',
      name: 'Harambe JV IP Co',
      kind: 'JV',
      jurisdiction: 'ZA',
      status: 'PROPOSED',
      role: 'Will own the new PCB built at the volume threshold; municipal-sector exclusivity',
      notes: 'Volume threshold and municipal-sector definition to agree. Needs both G-Matrix shareholders to approve (reserved matter: forming a subsidiary).',
    },
  ],
  holdings: [
    { holder: 'vmatrix', held: 'gmatrix', pct: 50, status: 'EXISTING', note: 'SHA cl 2.7: 500 shares' },
    { holder: 'ggg', held: 'gmatrix', pct: 50, status: 'EXISTING', note: 'SHA cl 2.7: 500 shares, bought from Zenzisa 31 (Graham Crooks)' },
    { holder: 'ggg', held: 'craig', pct: 65, status: 'EXISTING' },
    { holder: 'gasson-trust', held: 'mauritius', pct: 50, status: 'PROPOSED' },
    { holder: 'gmatrix', held: 'fidelity-jv', pct: 50, status: 'PROPOSED' },
    { holder: 'fidelity', held: 'fidelity-jv', pct: 50, status: 'PROPOSED' },
    { holder: 'gmatrix', held: 'harambe-jv', pct: 50, status: 'PROPOSED' },
    { holder: 'harambe', held: 'harambe-jv', pct: 50, status: 'PROPOSED' },
  ],
};
