/** Reseller candidates: de-duplication, status rules and conversion to a Reseller. Pure. */

export type CandidateStatus = 'FOUND' | 'QUALIFIED' | 'APPROVED' | 'REJECTED' | 'CONVERTED';

/** "https://www.Example.co.za/about" → "example.co.za". Null for anything that isn't a web address. */
export function normalizeDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  const raw = url.trim();
  if (!raw || /^[a-z][a-z0-9+.-]*:(?!\/\/)/i.test(raw)) return null; // mailto:, tel:, javascript:
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    return host.includes('.') ? host : null;
  } catch {
    return null;
  }
}

/** Company name reduced for matching: "ACME Security (Pty) Ltd" → "acmesecurity". */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(pty|ltd|limited|inc|llc|gmbh|sa|bv|plc|co|company|group)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export interface FoundCandidate {
  companyName: string;
  website: string | null;
}

/**
 * Split newly found companies into fresh ones and duplicates, by domain against existing candidates
 * and resellers (and within the batch). Without a website, fall back to the company name.
 */
export function dedupeCandidates<T extends FoundCandidate>(found: T[], existing: { domains: Iterable<string>; names: Iterable<string> }) {
  const domains = new Set([...existing.domains].map((d) => d.toLowerCase()));
  const names = new Set([...existing.names].map(nameKey));
  const fresh: (T & { domain: string | null })[] = [];
  const duplicates: T[] = [];
  for (const c of found) {
    const domain = normalizeDomain(c.website);
    const key = nameKey(c.companyName);
    if ((domain && domains.has(domain)) || (!domain && names.has(key))) {
      duplicates.push(c);
      continue;
    }
    if (domain) domains.add(domain);
    names.add(key);
    fresh.push({ ...c, domain });
  }
  return { fresh, duplicates };
}

/** Which statuses a person can move a candidate to. CONVERTED only comes from "Add to resellers". */
const NEXT: Record<CandidateStatus, CandidateStatus[]> = {
  FOUND: ['QUALIFIED', 'REJECTED'],
  QUALIFIED: ['APPROVED', 'REJECTED', 'FOUND'],
  APPROVED: ['QUALIFIED', 'REJECTED'],
  REJECTED: ['FOUND'],
  CONVERTED: [],
};

export function canMove(from: CandidateStatus, to: CandidateStatus): boolean {
  return NEXT[from].includes(to);
}

/** Null when the move is allowed, else why not. */
export function moveBlocker(c: { status: CandidateStatus; fitScore: number | null; profileSummary: string | null; introEmail: string | null }, to: CandidateStatus): string | null {
  if (!canMove(c.status, to)) return `A ${c.status.toLowerCase()} candidate can’t be marked ${to.toLowerCase()}.`;
  if (to === 'QUALIFIED' && c.fitScore === null) return 'Score all four fit fields before qualifying.';
  if (to === 'APPROVED' && (!c.profileSummary?.trim() || !c.introEmail?.trim())) return 'Write (or review) the profile and intro email before approving.';
  return null;
}

/** "Add to resellers" works once a person has qualified (or approved) the candidate. */
export function canConvert(status: CandidateStatus): boolean {
  return status === 'QUALIFIED' || status === 'APPROVED';
}

/** The new Reseller record: a prospect in the candidate's country, marked as found by market research. */
export function resellerFromCandidate(c: { companyName: string; website: string | null }, country: { code: string; name: string }) {
  return {
    registeredName: c.companyName.trim(),
    website: c.website,
    country: country.code,
    territory: country.name,
    status: 'PROSPECT' as const,
    source: 'market-research',
  };
}
