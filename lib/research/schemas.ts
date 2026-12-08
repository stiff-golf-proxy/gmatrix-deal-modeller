/**
 * The JSON each AI research step must return. Everything is validated with zod before anything is
 * saved: output that fails is rejected and logged. Note what is NOT here: no field sets a score,
 * weight, rank, stage or status. Suggested scores are stored as suggestions for a person to accept.
 */
import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
const url = z.string().trim().url().max(2000).refine((u) => /^https?:\/\//i.test(u), 'Must be an http(s) URL');

export const evidenceItem = z.object({
  claim: text(600),
  value: z.number().finite().nullable().optional(),
  unit: z.string().trim().max(40).nullable().optional(),
  sourceUrl: url.nullable(),
  sourceTitle: z.string().trim().max(300).nullable().optional(),
});
export type EvidenceItem = z.infer<typeof evidenceItem>;

const scoreSuggestion = z.number().min(0).max(10);

export const countryScoresOutput = z.object({
  factors: z
    .array(
      z.object({
        factor: z.enum(['SEVERITY', 'EASE_OF_ENTRY', 'NETWORK', 'ABILITY_TO_PAY']),
        suggestedScore: scoreSuggestion,
        reasoning: text(1500),
        evidence: z.array(evidenceItem).max(8),
      }),
    )
    .min(1)
    .max(4)
    .refine((f) => new Set(f.map((x) => x.factor)).size === f.length, 'Each factor at most once'),
});

export const PROFILE_FIELDS = ['cableOwners', 'targetBuyers', 'typeApproval', 'importRules', 'usdPayment', 'language', 'summary'] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export const PROFILE_LABEL: Record<ProfileField, string> = {
  cableOwners: 'Who owns the underground cable',
  targetBuyers: 'Main target buyers',
  typeApproval: 'Telecoms type approval (Sigfox / LoRaWAN device)',
  importRules: 'Import duty and restrictions',
  usdPayment: 'Receiving payment in USD / EUR',
  language: 'Language',
  summary: 'Summary',
};

const profileValue = z.object({ value: text(2000), evidence: z.array(evidenceItem).max(6) });
export const countryProfileOutput = z.object({
  fields: z.object(Object.fromEntries(PROFILE_FIELDS.map((f) => [f, profileValue.nullable().optional()])) as Record<ProfileField, z.ZodOptional<z.ZodNullable<typeof profileValue>>>),
});

const networkStatus = z.enum(['LIVE', 'PARTIAL', 'NONE', 'UNKNOWN']);
export const coverageOutput = z.object({
  sigfox: z.object({ status: networkStatus, operator: z.string().trim().max(120).nullable(), evidence: z.array(evidenceItem).max(6) }),
  lorawan: z.object({ status: networkStatus, band: z.string().trim().max(20).nullable(), evidence: z.array(evidenceItem).max(6) }),
});

export const CATEGORIES = ['SECURITY_INTEGRATOR', 'IOT_TELEMETRY', 'SIGFOX_PARTNER', 'LORAWAN_PARTNER', 'UTILITY_CONTRACTOR', 'OTHER'] as const;
export const findResellersOutput = z.object({
  candidates: z
    .array(
      z.object({
        companyName: text(160),
        website: url.nullable(),
        category: z.enum(CATEGORIES),
        sectors: z.array(z.string().trim().min(1).max(60)).max(8),
        evidence: z.array(evidenceItem).max(4),
      }),
    )
    .max(15),
});

const fitSuggestion = z.object({ score: scoreSuggestion, reasoning: text(600) });
export const candidateProfileOutput = z.object({
  summary: text(1500),
  introEmail: text(3000),
  contactEmail: z.string().trim().email().max(200).nullable(),
  suggestedFit: z.object({ fitSectors: fitSuggestion, fitInstall: fitSuggestion, fitFinance: fitSuggestion, fitNetwork: fitSuggestion }),
  evidence: z.array(evidenceItem).max(6),
});

export const OUTPUT_SCHEMAS = {
  COUNTRY_SCORES: countryScoresOutput,
  COUNTRY_PROFILE: countryProfileOutput,
  COVERAGE_CHECK: coverageOutput,
  FIND_RESELLERS: findResellersOutput,
  CANDIDATE_PROFILE: candidateProfileOutput,
} as const;
export type RunType = keyof typeof OUTPUT_SCHEMAS;
export type RunOutput<T extends RunType> = z.infer<(typeof OUTPUT_SCHEMAS)[T]>;

/** The schema as JSON Schema text, for the prompt. */
export function schemaText(type: RunType): string {
  return JSON.stringify(z.toJSONSchema(OUTPUT_SCHEMAS[type]), null, 1);
}

/**
 * Pull the JSON object out of the model's final text (a ```json block, or the outermost braces) and
 * validate it. Returns the data, or the reason it was rejected — never a partial result.
 */
export function parseOutput<T extends RunType>(type: T, raw: string): { ok: true; data: RunOutput<T> } | { ok: false; error: string } {
  const fenced = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]!.trim());
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  const candidates = [...fenced.reverse(), ...(start >= 0 && end > start ? [raw.slice(start, end + 1)] : [])];
  if (!candidates.length) return { ok: false, error: 'No JSON object in the reply.' };
  let lastError = 'Invalid JSON.';
  for (const c of candidates) {
    let json: unknown;
    try {
      json = JSON.parse(c);
    } catch {
      lastError = 'The reply was not valid JSON.';
      continue;
    }
    const parsed = OUTPUT_SCHEMAS[type].safeParse(json);
    if (parsed.success) return { ok: true, data: parsed.data as RunOutput<T> };
    lastError = `The reply did not match the schema: ${parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.') || '(root)'} ${i.message}`)
      .join('; ')}`;
  }
  return { ok: false, error: lastError };
}

/**
 * Keep a source URL only if the web search actually returned it in this run; anything else becomes
 * unsourced (shown as such and excluded from scoring until a person confirms it).
 */
export function verifySource<E extends { sourceUrl: string | null }>(e: E, seen: Set<string>): E {
  if (!e.sourceUrl) return e;
  return seen.has(canonicalUrl(e.sourceUrl)) ? e : { ...e, sourceUrl: null };
}

export function canonicalUrl(u: string): string {
  try {
    const x = new URL(u.trim());
    x.hash = '';
    return `${x.protocol}//${x.hostname.toLowerCase().replace(/^www\./, '')}${x.pathname.replace(/\/$/, '')}${x.search}`;
  } catch {
    return u.trim();
  }
}
