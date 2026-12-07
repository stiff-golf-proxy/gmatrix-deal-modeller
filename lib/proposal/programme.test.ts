import { describe, expect, it } from 'vitest';
import { parseProgramme, runProgramme } from '@/lib/programme';
import { ALL_PROGRAMMES } from '@/lib/programme/fixtures';
import { buildProposal, defaultProposalSettings } from './model';
import { buildProgrammeOffer } from './programme';

const all = Object.values(ALL_PROGRAMMES).map((r) => ({ key: r.key, p: parseProgramme(r.programme) }));

describe('programme offer', () => {
  it.each(all)('$key shows only billed, enabled lines with a price', ({ p }) => {
    const o = buildProgrammeOffer(p);
    expect(o.lines.length).toBeGreaterThan(0);
    for (const l of o.lines) {
      const s = p.streams.find((x) => x.key === l.key)!;
      expect(s.enabled).toBe(true);
      expect(s.billing).toBe('BILLED');
      expect(l.price).toBeGreaterThan(0);
    }
    expect(o.totalValue).toBeGreaterThan(0);
  });

  it.each(all)('$key carries no cost, margin, odds or internal notes', ({ p }) => {
    const r = runProgramme(p);
    const text = JSON.stringify(buildProgrammeOffer(p));
    for (const word of ['cost', 'margin', 'probability', 'funding', 'npv', 'irr']) expect(text.toLowerCase()).not.toContain(`"${word}`);
    for (const s of p.streams) if (s.note) expect(text).not.toContain(s.note);
    for (const a of p.assumptions) if (a.note) expect(text).not.toContain(a.note);
    // No unit cost appears as a price.
    const costs = new Set(r.streams.filter((s) => s.unitCost > 0 && s.unitCost !== s.unitPrice).map((s) => s.unitCost));
    for (const l of buildProgrammeOffer(p).lines) expect(costs.has(l.price)).toBe(false);
  });

  it('leaves out hidden lines', () => {
    const { p } = all[0]!;
    const first = buildProgrammeOffer(p).lines[0]!.key;
    expect(buildProgrammeOffer(p, [first]).lines.some((l) => l.key === first)).toBe(false);
  });

  it('describes a development fee’s payments and credit', () => {
    const p = parseProgramme({ horizonMonths: 24, rollout: { unitLabel: 'units', phases: [{ label: 'Rollout', startMonth: 2, endMonth: 6, units: 50 }] }, streams: [
      { key: 'dev', type: 'PROJECT', label: 'Development', group: 'DEVELOPMENT', price: 100_000, cost: 60_000, costMonths: { startMonth: 1, endMonth: 3 }, payments: [{ month: 1, pct: 50 }, { month: 3, pct: 50 }], creditAgainst: ['unit'] },
      { key: 'unit', type: 'UNIT_SALE', label: 'Device', group: 'HARDWARE', unitCost: 800, unitPrice: 1_500 },
    ] });
    const dev = buildProgrammeOffer(p).lines.find((l) => l.key === 'dev')!;
    expect(dev.terms).toBe('50% in month 1, 50% in month 3; credited against Device invoices');
  });
});

describe('proposal with an opportunity model', () => {
  const base = { reference: 'GM-1', title: 'T', companyName: 'G Matrix', customer: { name: 'C', contact: null, address: null, registrationNo: null }, selectedId: '', vatRatePct: 15, today: new Date('2026-12-07') };
  it('uses the programme when there are no scenarios, and skips the theft-cost return', () => {
    const settings = { ...defaultProposalSettings(30), theftCosts: [{ label: 'Cable', annualAmount: 100_000 }] };
    const m = buildProposal({ ...base, scenarios: [], settings, programme: all[0]!.p });
    expect(m.programme?.lines.length).toBeGreaterThan(0);
    expect(m.roi).toBeNull();
    expect(m.keyTerms.some((t) => t.startsWith('Month 1 is the month the order is placed'))).toBe(true);
  });
  it('is unchanged for deals without one', () => {
    expect(buildProposal({ ...base, scenarios: [], settings: defaultProposalSettings(30) }).programme).toBeNull();
  });
});
