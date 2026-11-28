/**
 * Agreement selection rules (brief §3.1, §10.1). Pure: deal facts + rules → the agreement pack,
 * with a plain-language reason for every agreement. No template is hard-coded here; rules and
 * templates both come from the database (Settings → Agreements).
 */

export type Structure = 'SALE' | 'RENTAL' | 'INSTALMENT' | 'HYBRID' | 'PILOT';
export type Feature = 'SLA' | 'PERSONAL_DATA';

export interface DealFacts {
  structure: Structure;
  channel: 'DIRECT' | 'RESELLER';
  customerType: 'COMPANY' | 'RESELLER';
  hasSignedMsa: boolean;
  hasSignedResellerAgreement: boolean;
  dealValue: number; // contract value excl. VAT
  termMonths: number;
  products: string[]; // SKUs
  features: Feature[];
}

export type ConditionField = keyof DealFacts;
export type Operator = 'eq' | 'neq' | 'includes' | 'excludes' | 'gte' | 'lte';

export interface Condition {
  field: ConditionField;
  op: Operator;
  value: string | number | boolean;
}

export interface Rule {
  id: string;
  priority: number;
  description: string;
  conditions: Condition[];
  templateIds: string[];
  mode: 'include' | 'replace';
  active: boolean;
}

export interface SelectedAgreement {
  templateId: string;
  ruleId: string;
  reason: string;
}

export interface Selection {
  agreements: SelectedAgreement[];
  /** Rules that matched, in the order applied. */
  matched: string[];
  /** True when no active rule matched — the user (or the Advisor) must choose, and a rule is missing. */
  uncovered: boolean;
}

export const FIELD_LABEL: Record<ConditionField, string> = {
  structure: 'structure',
  channel: 'channel',
  customerType: 'customer type',
  hasSignedMsa: 'customer has a signed MSA',
  hasSignedResellerAgreement: 'reseller has a signed agreement',
  dealValue: 'deal value',
  termMonths: 'term (months)',
  products: 'products',
  features: 'special features',
};

export function test(c: Condition, f: DealFacts): boolean {
  const actual = f[c.field];
  switch (c.op) {
    case 'eq':
      return actual === c.value;
    case 'neq':
      return actual !== c.value;
    case 'includes':
      return Array.isArray(actual) && (actual as (string | number)[]).includes(c.value as string);
    case 'excludes':
      return Array.isArray(actual) && !(actual as (string | number)[]).includes(c.value as string);
    case 'gte':
      return typeof actual === 'number' && actual >= Number(c.value);
    case 'lte':
      return typeof actual === 'number' && actual <= Number(c.value);
  }
}

/** Plain-language form of a rule's conditions, e.g. "structure is rental and the customer has no signed MSA". */
const BOOLEAN_PHRASE: Partial<Record<ConditionField, [string, string]>> = {
  hasSignedMsa: ['the customer has a signed MSA', 'the customer has no signed MSA'],
  hasSignedResellerAgreement: ['the reseller has a signed agreement', 'the reseller has no signed agreement'],
};

export function describeConditions(conditions: Condition[]): string {
  const op: Record<Operator, string> = { eq: 'is', neq: 'is not', includes: 'includes', excludes: 'does not include', gte: 'is at least', lte: 'is at most' };
  const val = (v: Condition['value']) => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v).replace(/_/g, ' ').toLowerCase());
  return conditions
    .map((c) => {
      const phrase = BOOLEAN_PHRASE[c.field];
      if (phrase && typeof c.value === 'boolean' && (c.op === 'eq' || c.op === 'neq')) return phrase[(c.op === 'eq') === c.value ? 0 : 1];
      return `${FIELD_LABEL[c.field]} ${op[c.op]} ${val(c.value)}`;
    })
    .join(' and ');
}

/**
 * Apply rules in priority order (lowest number first). An `include` rule adds its agreements; a
 * `replace` rule sets the pack to exactly its agreements and stops. Duplicates are dropped, keeping
 * the first reason.
 */
export function selectAgreements(facts: DealFacts, rules: Rule[], templateName: (id: string) => string = (id) => id): Selection {
  const out: SelectedAgreement[] = [];
  const matched: string[] = [];
  for (const r of [...rules].filter((x) => x.active).sort((a, b) => a.priority - b.priority)) {
    if (!r.conditions.every((c) => test(c, facts))) continue;
    matched.push(r.id);
    const reasonFor = (tid: string) => `${templateName(tid)} — because ${describeConditions(r.conditions)}.`;
    if (r.mode === 'replace') {
      return { agreements: r.templateIds.map((t) => ({ templateId: t, ruleId: r.id, reason: reasonFor(t) })), matched, uncovered: false };
    }
    for (const t of r.templateIds) if (!out.some((a) => a.templateId === t)) out.push({ templateId: t, ruleId: r.id, reason: reasonFor(t) });
  }
  return { agreements: out, matched, uncovered: out.length === 0 };
}
