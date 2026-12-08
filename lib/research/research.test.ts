import { describe, expect, it } from 'vitest';
import { can } from '@/lib/auth/permissions';
import { isCountryCode } from '@/lib/geo/countries';
import { canConvert, dedupeCandidates, moveBlocker, nameKey, normalizeDomain, resellerFromCandidate } from './candidates';
import { coverageChange, coverageDue, mergeCoverage, type CoverageState } from './coverage';
import { DEFAULT_FIT_WEIGHTS, fitScore, validateFitWeights } from './fit';
import { canAcceptSuggestion, coverageFlag, DEFAULT_WEIGHTS, evidenceStats, rankCountries, validateWeights, weightedScore, type Scores } from './ranking';
import { canonicalUrl, parseOutput, verifySource } from './schemas';
import { CANDIDATE_COUNTRIES } from './seed';

const full = (s: number, n: number, e: number, a: number): Scores => ({ severity: s, network: n, easeOfEntry: e, abilityToPay: a });
const row = (code: string, scores: Partial<Scores>) => ({ countryCode: code, severity: null, network: null, easeOfEntry: null, abilityToPay: null, ...scores });

describe('ranking: weighting', () => {
  it('uses the default weights 40/30/20/10', () => {
    expect(DEFAULT_WEIGHTS).toEqual({ severity: 40, easeOfEntry: 30, network: 20, abilityToPay: 10 });
    // 8×0.4 + 6×0.3 + 5×0.2 + 2×0.1 = 3.2 + 1.8 + 1.0 + 0.2
    expect(weightedScore(full(8, 5, 6, 2), DEFAULT_WEIGHTS)).toBe(6.2);
  });

  it('re-sorts when the weights change', () => {
    const rows = [row('AA', full(9, 1, 1, 1)), row('BB', full(1, 9, 9, 9))];
    expect(rankCountries(rows, DEFAULT_WEIGHTS).ranked.map((r) => r.countryCode)).toEqual(['BB', 'AA']);
    expect(rankCountries(rows, { severity: 100, easeOfEntry: 0, network: 0, abilityToPay: 0 }).ranked.map((r) => r.countryCode)).toEqual(['AA', 'BB']);
  });

  it('breaks ties by country code and numbers ranks from 1', () => {
    const { ranked } = rankCountries([row('ZZ', full(5, 5, 5, 5)), row('AA', full(5, 5, 5, 5))], DEFAULT_WEIGHTS);
    expect(ranked.map((r) => [r.countryCode, r.rank])).toEqual([['AA', 1], ['ZZ', 2]]);
  });
});

describe('ranking: weights must total 100', () => {
  it('accepts 100 and rejects anything else', () => {
    expect(validateWeights(DEFAULT_WEIGHTS)).toBeNull();
    expect(validateWeights({ severity: 40, easeOfEntry: 30, network: 20, abilityToPay: 20 })).toMatch(/total 100/);
    expect(validateWeights({ severity: 110, easeOfEntry: -10, network: 0, abilityToPay: 0 })).toMatch(/between 0 and 100/);
  });
  it('gives no score while the weights are invalid', () => {
    expect(weightedScore(full(5, 5, 5, 5), { severity: 50, easeOfEntry: 50, network: 50, abilityToPay: 0 })).toBeNull();
  });
});

describe('ranking: unscored countries get no rank', () => {
  it('puts any country with a missing factor in "needs scores"', () => {
    const rows = [row('AA', full(5, 5, 5, 5)), row('BB', { severity: 9, network: 9, easeOfEntry: 9 }), row('CC', {})];
    const { ranked, needsScores } = rankCountries(rows, DEFAULT_WEIGHTS);
    expect(ranked.map((r) => r.countryCode)).toEqual(['AA']);
    expect(needsScores.map((r) => r.countryCode)).toEqual(['BB', 'CC']);
  });
  it('treats 0 as a real score, not a missing one', () => {
    expect(weightedScore(full(0, 0, 0, 0), DEFAULT_WEIGHTS)).toBe(0);
  });
});

describe('ranking: coverage never removes a country', () => {
  it('flags coverage without dropping or re-scoring anyone', () => {
    const rows = [
      { ...row('AA', full(5, 5, 5, 5)), sigfoxStatus: 'LIVE' as const, lorawanStatus: 'UNKNOWN' as const },
      { ...row('BB', full(6, 6, 6, 6)), sigfoxStatus: 'NONE' as const, lorawanStatus: 'LIVE' as const },
      { ...row('CC', full(7, 7, 7, 7)), sigfoxStatus: 'NONE' as const, lorawanStatus: 'NONE' as const },
      { ...row('DD', {}), sigfoxStatus: 'NONE' as const, lorawanStatus: 'NONE' as const },
    ];
    const { ranked, needsScores } = rankCountries(rows, DEFAULT_WEIGHTS);
    expect(ranked.length + needsScores.length).toBe(rows.length);
    expect(ranked[0]!.countryCode).toBe('CC'); // no supported network, still ranked on its scores
    expect(ranked.map((r) => coverageFlag(r))).toEqual(['NO_NETWORK', 'LORAWAN_ONLY', 'SIGFOX']);
    expect(coverageFlag({ sigfoxStatus: 'UNKNOWN', lorawanStatus: 'UNKNOWN' })).toBe('UNCHECKED');
    expect(coverageFlag({ sigfoxStatus: 'PARTIAL', lorawanStatus: 'LIVE' })).toBe('SIGFOX');
  });
});

describe('ranking: unsourced figures are excluded', () => {
  const sourced = { sourceUrl: 'https://example.org/a', confirmedAt: null };
  const unsourced = { sourceUrl: null, confirmedAt: null };
  const confirmed = { sourceUrl: null, confirmedAt: new Date() };
  it('counts only sourced or confirmed evidence', () => {
    expect(evidenceStats([sourced, unsourced, confirmed])).toEqual({ total: 3, usable: 2, unsourced: 1 });
  });
  it('will not accept an AI score backed only by unsourced claims', () => {
    expect(canAcceptSuggestion([unsourced, unsourced])).toBe(false);
    expect(canAcceptSuggestion([])).toBe(false);
    expect(canAcceptSuggestion([unsourced, sourced])).toBe(true);
    expect(canAcceptSuggestion([confirmed])).toBe(true);
  });
  it('strips source URLs the search never returned, making the claim unsourced', () => {
    const seen = new Set([canonicalUrl('https://www.utility.example/report#p2')]);
    expect(verifySource({ claim: 'x', sourceUrl: 'https://utility.example/report/' }, seen).sourceUrl).toBe('https://utility.example/report/');
    expect(verifySource({ claim: 'x', sourceUrl: 'https://made-up.example/' }, seen).sourceUrl).toBeNull();
  });
});

describe('AI output validation', () => {
  const good = {
    factors: [{ factor: 'SEVERITY', suggestedScore: 7, reasoning: 'Many reported incidents.', evidence: [{ claim: '1 200 incidents in 2025', value: 1200, unit: 'incidents', sourceUrl: 'https://example.org/r', sourceTitle: 'Report' }] }],
  };
  it('accepts a valid reply inside a json block', () => {
    const r = parseOutput('COUNTRY_SCORES', `Here you go:\n\`\`\`json\n${JSON.stringify(good)}\n\`\`\``);
    expect(r.ok).toBe(true);
  });
  it('rejects non-JSON, wrong shapes and out-of-range scores', () => {
    expect(parseOutput('COUNTRY_SCORES', 'I could not find anything.').ok).toBe(false);
    expect(parseOutput('COUNTRY_SCORES', '```json\n{ not json }\n```').ok).toBe(false);
    expect(parseOutput('COUNTRY_SCORES', JSON.stringify({ factors: [{ ...good.factors[0], suggestedScore: 14 }] })).ok).toBe(false);
    expect(parseOutput('COUNTRY_SCORES', JSON.stringify({ factors: [{ ...good.factors[0], factor: 'STAGE' }] })).ok).toBe(false);
    expect(parseOutput('COUNTRY_SCORES', JSON.stringify({ factors: [good.factors[0], good.factors[0]] })).ok).toBe(false);
    expect(parseOutput('FIND_RESELLERS', JSON.stringify({ candidates: [{ companyName: 'X', website: 'javascript:alert(1)', category: 'OTHER', sectors: [], evidence: [] }] })).ok).toBe(false);
    expect(parseOutput('CANDIDATE_PROFILE', JSON.stringify({ summary: 'x', introEmail: 'y', contactEmail: 'not-an-email', suggestedFit: {}, evidence: [] })).ok).toBe(false);
  });
  it('has no field that sets a score, stage or status directly', () => {
    const r = parseOutput('COVERAGE_CHECK', JSON.stringify({ sigfox: { status: 'LIVE', operator: 'Op', evidence: [] }, lorawan: { status: 'UNKNOWN', band: null, evidence: [] }, stage: 'ACTIVE' }));
    expect(r.ok).toBe(true);
    if (r.ok) expect('stage' in r.data).toBe(false); // unknown keys are stripped, never saved
  });
});

describe('coverage recheck', () => {
  const now = new Date('2026-12-08T06:00:00Z');
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
  it('rechecks shortlisted and profiled countries weekly', () => {
    expect(coverageDue({ shortlisted: true, stage: 'CANDIDATE', coverageCheckedAt: null }, now)).toBe(true);
    expect(coverageDue({ shortlisted: false, stage: 'PROFILED', coverageCheckedAt: days(6) }, now)).toBe(false);
    expect(coverageDue({ shortlisted: false, stage: 'SHORTLISTED', coverageCheckedAt: days(7) }, now)).toBe(true);
    expect(coverageDue({ shortlisted: false, stage: 'CANDIDATE', coverageCheckedAt: null }, now)).toBe(false);
    expect(coverageDue({ shortlisted: false, stage: 'PARKED', coverageCheckedAt: days(30) }, now)).toBe(false);
  });
  const s = (o: Partial<CoverageState>): CoverageState => ({ sigfoxStatus: 'LIVE', sigfoxOperator: 'Op A', lorawanStatus: 'NONE', lorawanBand: null, ...o });
  it('detects status and operator changes', () => {
    expect(coverageChange(s({}), s({ sigfoxStatus: 'NONE' }))).toBe('Sigfox live → none');
    expect(coverageChange(s({}), s({ sigfoxOperator: 'Op B' }))).toBe('Sigfox operator Op A → Op B');
    expect(coverageChange(s({}), s({ lorawanStatus: 'LIVE' }))).toBe('LoRaWAN none → live');
    expect(coverageChange(s({}), s({}))).toBeNull();
  });
  it('raises no alert on a first check or an inconclusive one', () => {
    expect(coverageChange(s({ sigfoxStatus: 'UNKNOWN', lorawanStatus: 'UNKNOWN' }), s({}))).toBeNull();
    expect(coverageChange(s({}), s({ sigfoxStatus: 'UNKNOWN' }))).toBeNull();
    expect(mergeCoverage(s({}), s({ sigfoxStatus: 'UNKNOWN', sigfoxOperator: null })).sigfoxStatus).toBe('LIVE');
  });
});

describe('reseller candidates', () => {
  it('normalises domains', () => {
    expect(normalizeDomain('https://www.Example.co.za/about?x=1')).toBe('example.co.za');
    expect(normalizeDomain('example.com')).toBe('example.com');
    expect(normalizeDomain('mailto:a@b.com')).toBeNull();
    expect(normalizeDomain('')).toBeNull();
  });
  it('de-duplicates by domain against candidates, resellers and the batch', () => {
    const found = [
      { companyName: 'Alpha Security', website: 'https://alpha.example' },
      { companyName: 'Alpha Security Ltd', website: 'http://www.alpha.example/contact' },
      { companyName: 'Beta IoT', website: 'https://beta.example' },
      { companyName: 'Gamma (Pty) Ltd', website: null },
      { companyName: 'Delta', website: null },
    ];
    const { fresh, duplicates } = dedupeCandidates(found, { domains: ['beta.example'], names: ['Gamma'] });
    expect(fresh.map((f) => [f.companyName, f.domain])).toEqual([['Alpha Security', 'alpha.example'], ['Delta', null]]);
    expect(duplicates.map((d) => d.companyName)).toEqual(['Alpha Security Ltd', 'Beta IoT', 'Gamma (Pty) Ltd']);
    expect(nameKey('ACME Security (Pty) Ltd')).toBe('acmesecurity');
  });
  it('lets a person move status only along allowed steps', () => {
    const c = { status: 'FOUND' as const, fitScore: null, profileSummary: null, introEmail: null };
    expect(moveBlocker(c, 'QUALIFIED')).toMatch(/Score all four/);
    expect(moveBlocker({ ...c, fitScore: 7 }, 'QUALIFIED')).toBeNull();
    expect(moveBlocker({ ...c, status: 'QUALIFIED', fitScore: 7 }, 'APPROVED')).toMatch(/profile and intro email/);
    expect(moveBlocker({ ...c, status: 'QUALIFIED', fitScore: 7, profileSummary: 'p', introEmail: 'e' }, 'APPROVED')).toBeNull();
    expect(moveBlocker({ ...c, status: 'CONVERTED' }, 'FOUND')).toMatch(/can’t/);
    expect(moveBlocker(c, 'CONVERTED')).toMatch(/can’t/);
  });
  it('converts a qualified candidate into a prospect reseller', () => {
    expect(canConvert('FOUND')).toBe(false);
    expect(canConvert('QUALIFIED')).toBe(true);
    expect(canConvert('APPROVED')).toBe(true);
    expect(canConvert('CONVERTED')).toBe(false);
    expect(resellerFromCandidate({ companyName: ' Alpha Security ', website: 'https://alpha.example' }, { code: 'KE', name: 'Kenya' })).toEqual({
      registeredName: 'Alpha Security',
      website: 'https://alpha.example',
      country: 'KE',
      territory: 'Kenya',
      status: 'PROSPECT',
      source: 'market-research',
    });
  });
  it('scores fit with equal weights by default, only when fully scored', () => {
    expect(validateFitWeights(DEFAULT_FIT_WEIGHTS)).toBeNull();
    expect(fitScore({ fitSectors: 8, fitInstall: 6, fitFinance: 4, fitNetwork: 2 })).toBe(5);
    expect(fitScore({ fitSectors: 8, fitInstall: 6, fitFinance: 4, fitNetwork: null })).toBeNull();
  });
});

describe('starting countries', () => {
  it('lists about 40 real, unique countries with no scores', () => {
    expect(CANDIDATE_COUNTRIES.length).toBeGreaterThanOrEqual(38);
    expect(new Set(CANDIDATE_COUNTRIES).size).toBe(CANDIDATE_COUNTRIES.length);
    expect(CANDIDATE_COUNTRIES.every(isCountryCode)).toBe(true);
  });
});

describe('research permissions', () => {
  it('Admin and Management view and edit research; Sales cannot', () => {
    for (const p of ['research.view', 'research.edit'] as const) {
      expect(can('ADMIN', p)).toBe(true);
      expect(can('MANAGEMENT', p)).toBe(true);
      expect(can('SALES', p)).toBe(false);
    }
  });
});
