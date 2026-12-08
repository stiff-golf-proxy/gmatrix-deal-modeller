import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { deskFile } from './deskResearch';
import { canAcceptSuggestion } from './ranking';
import { CANDIDATE_COUNTRIES } from './seed';

const data = JSON.parse(readFileSync(path.join(__dirname, 'desk-research.json'), 'utf8'));

describe('desk research data', () => {
  const parsed = deskFile.parse(data);
  it('covers only candidate countries, each once', () => {
    const codes = parsed.countries.map((c) => c.countryCode);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(CANDIDATE_COUNTRIES as readonly string[]).toContain(c);
  });
  it('has a sourced item behind every suggested score, so each can be accepted', () => {
    for (const c of parsed.countries) for (const f of c.factors) expect(canAcceptSuggestion(f.evidence.map((e) => ({ sourceUrl: e.sourceUrl, confirmedAt: null }))), `${c.countryCode} ${f.factor}`).toBe(true);
  });
});
