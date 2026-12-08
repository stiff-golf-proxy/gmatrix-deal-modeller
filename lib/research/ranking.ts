/**
 * Country ranking for Strategy → Markets. Deterministic and pure: the AI never sets a score, weight
 * or rank. Scores (0–10) are entered or confirmed by a person; this file turns them into a ranking.
 */

export const FACTORS = ['severity', 'easeOfEntry', 'network', 'abilityToPay'] as const;
export type FactorKey = (typeof FACTORS)[number];

/** The database enum for each scored factor (MarketEvidence.factor). */
export const FACTOR_ENUM: Record<FactorKey, 'SEVERITY' | 'EASE_OF_ENTRY' | 'NETWORK' | 'ABILITY_TO_PAY'> = {
  severity: 'SEVERITY',
  easeOfEntry: 'EASE_OF_ENTRY',
  network: 'NETWORK',
  abilityToPay: 'ABILITY_TO_PAY',
};
export const FACTOR_FROM_ENUM = Object.fromEntries(Object.entries(FACTOR_ENUM).map(([k, v]) => [v, k])) as Record<string, FactorKey>;

export const FACTOR_LABEL: Record<FactorKey, string> = { severity: 'Severity', easeOfEntry: 'Ease of entry', network: 'Network size', abilityToPay: 'Ability to pay' };
export const FACTOR_HELP: Record<FactorKey, string> = {
  severity: 'Reported cable theft incidents, outages and losses to utilities, telecoms and rail.',
  easeOfEntry: 'Capable local integrators, import duties and restrictions, type approval, upfront payment in USD/EUR, language, existing links.',
  network: 'Extent of underground copper cable to protect.',
  abilityToPay: 'Budget of cable owners for prevention. Low weight: resellers pay upfront, so there is no credit risk.',
};

/** Weights in percent; they must total 100. */
export type Weights = Record<FactorKey, number>;
export const DEFAULT_WEIGHTS: Weights = { severity: 40, easeOfEntry: 30, network: 20, abilityToPay: 10 };

export type Scores = Record<FactorKey, number | null>;

export function weightsTotal(w: Weights): number {
  return FACTORS.reduce((t, f) => t + w[f], 0);
}

/** Null when valid, else the reason. */
export function validateWeights(w: Weights): string | null {
  for (const f of FACTORS) {
    const v = w[f];
    if (!Number.isFinite(v) || v < 0 || v > 100) return `${FACTOR_LABEL[f]} must be between 0 and 100%.`;
  }
  const total = weightsTotal(w);
  if (Math.abs(total - 100) > 1e-6) return `Weights must total 100% (now ${Math.round(total * 10) / 10}%).`;
  return null;
}

export function isValidScore(v: number | null): boolean {
  return v === null || (Number.isFinite(v) && v >= 0 && v <= 10);
}

/** Σ(score × weight), on the 0–10 scale. Null when any factor is unscored or the weights are invalid. */
export function weightedScore(scores: Scores, w: Weights): number | null {
  if (validateWeights(w)) return null;
  let total = 0;
  for (const f of FACTORS) {
    const s = scores[f];
    if (s === null || s === undefined || !isValidScore(s)) return null;
    total += s * (w[f] / 100);
  }
  return Math.round(total * 100) / 100;
}

export type NetworkStatus = 'UNKNOWN' | 'NONE' | 'PARTIAL' | 'LIVE';
export type CoverageFlag = 'SIGFOX' | 'LORAWAN_ONLY' | 'NO_NETWORK' | 'UNCHECKED';

/**
 * Coverage is a flag, never a factor: it labels a country but never removes it or changes its score.
 * Sigfox live (or partial) → SIGFOX; else LoRaWAN → LORAWAN_ONLY; both checked and absent → NO_NETWORK.
 */
export function coverageFlag(c: { sigfoxStatus: NetworkStatus; lorawanStatus: NetworkStatus }): CoverageFlag {
  const has = (s: NetworkStatus) => s === 'LIVE' || s === 'PARTIAL';
  if (has(c.sigfoxStatus)) return 'SIGFOX';
  if (has(c.lorawanStatus)) return 'LORAWAN_ONLY';
  if (c.sigfoxStatus === 'NONE' && c.lorawanStatus === 'NONE') return 'NO_NETWORK';
  return 'UNCHECKED';
}

export interface EvidenceLike {
  sourceUrl: string | null;
  confirmedAt: Date | string | null;
}

/** Evidence counts only with a source URL or a person's confirmation. Unsourced AI claims never count. */
export function isUsableEvidence(e: EvidenceLike): boolean {
  return !!e.sourceUrl || !!e.confirmedAt;
}
export function isUnsourced(e: EvidenceLike): boolean {
  return !e.sourceUrl && !e.confirmedAt;
}

export function evidenceStats(evidence: EvidenceLike[]) {
  return { total: evidence.length, usable: evidence.filter(isUsableEvidence).length, unsourced: evidence.filter(isUnsourced).length };
}

/**
 * Accepting an AI-suggested score needs evidence a person can stand behind: at least one item with a
 * source or a confirmation. Unsourced claims alone are excluded. (A person can always type their own score.)
 */
export function canAcceptSuggestion(evidenceForFactor: EvidenceLike[]): boolean {
  return evidenceForFactor.some(isUsableEvidence);
}

export type RankInput = Scores & { countryCode: string };
export type Ranked<T extends RankInput> = T & { weighted: number; rank: number };

/**
 * Rank countries by weighted score (highest first, ties by country code). Countries with any factor
 * unscored get no rank and go in `needsScores`. Nothing is ever dropped: ranked + needsScores = input.
 */
export function rankCountries<T extends RankInput>(rows: T[], w: Weights): { ranked: Ranked<T>[]; needsScores: T[] } {
  const ranked: Ranked<T>[] = [];
  const needsScores: T[] = [];
  for (const r of rows) {
    const weighted = weightedScore(r, w);
    if (weighted === null) needsScores.push(r);
    else ranked.push({ ...r, weighted, rank: 0 });
  }
  ranked.sort((a, b) => b.weighted - a.weighted || a.countryCode.localeCompare(b.countryCode));
  ranked.forEach((r, i) => (r.rank = i + 1));
  needsScores.sort((a, b) => a.countryCode.localeCompare(b.countryCode));
  return { ranked, needsScores };
}
