import type { NetworkStatus } from './ranking';

/** Coverage is rechecked weekly for countries a person has moved forward. */
export const COVERAGE_RECHECK_DAYS = 7;

export function coverageEligible(c: { shortlisted: boolean; stage: string }): boolean {
  return c.shortlisted || c.stage === 'SHORTLISTED' || c.stage === 'PROFILED';
}

export function coverageDue(c: { shortlisted: boolean; stage: string; coverageCheckedAt: Date | null }, now: Date): boolean {
  if (!coverageEligible(c)) return false;
  if (!c.coverageCheckedAt) return true;
  return now.getTime() - c.coverageCheckedAt.getTime() >= COVERAGE_RECHECK_DAYS * 86_400_000;
}

export interface CoverageState {
  sigfoxStatus: NetworkStatus;
  sigfoxOperator: string | null;
  lorawanStatus: NetworkStatus;
  lorawanBand: string | null;
}

const LABEL: Record<NetworkStatus, string> = { UNKNOWN: 'unknown', NONE: 'none', PARTIAL: 'partial', LIVE: 'live' };
const norm = (s: string) => s.trim().toLowerCase();
const known = (s: NetworkStatus) => s !== 'UNKNOWN';

/**
 * What changed between two coverage states, in words, or null. The first check (from UNKNOWN) and an
 * UNKNOWN answer (the check couldn't tell) are not changes: no alert is raised on missing data.
 */
export function coverageChange(before: CoverageState, after: CoverageState): string | null {
  const parts: string[] = [];
  if (known(before.sigfoxStatus) && known(after.sigfoxStatus)) {
    if (before.sigfoxStatus !== after.sigfoxStatus) parts.push(`Sigfox ${LABEL[before.sigfoxStatus]} → ${LABEL[after.sigfoxStatus]}`);
    else if (before.sigfoxOperator && after.sigfoxOperator && norm(before.sigfoxOperator) !== norm(after.sigfoxOperator)) parts.push(`Sigfox operator ${before.sigfoxOperator} → ${after.sigfoxOperator}`);
  }
  if (known(before.lorawanStatus) && known(after.lorawanStatus) && before.lorawanStatus !== after.lorawanStatus) parts.push(`LoRaWAN ${LABEL[before.lorawanStatus]} → ${LABEL[after.lorawanStatus]}`);
  return parts.length ? parts.join('; ') : null;
}

/** Merge a check into the current state: an UNKNOWN answer keeps what was known. */
export function mergeCoverage(before: CoverageState, check: CoverageState): CoverageState {
  const sigUnknown = check.sigfoxStatus === 'UNKNOWN';
  return {
    sigfoxStatus: sigUnknown ? before.sigfoxStatus : check.sigfoxStatus,
    sigfoxOperator: sigUnknown ? before.sigfoxOperator : (check.sigfoxOperator ?? before.sigfoxOperator),
    lorawanStatus: check.lorawanStatus === 'UNKNOWN' ? before.lorawanStatus : check.lorawanStatus,
    lorawanBand: check.lorawanBand ?? before.lorawanBand,
  };
}
