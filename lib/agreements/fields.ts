/**
 * Field mapping (brief §10.1): each DraftSmith template field is mapped to a source path. Values are
 * resolved from the deal, the customer, the catalogue, user input in the pre-flight review, or a
 * default — and every value carries its source so the user can see where it came from.
 */

import type { TemplateField } from '@/lib/integrations/draftsmith/types';

export type Source = 'Deal' | 'Customer' | 'Catalogue' | 'Default' | 'You';

export interface AgreementContext {
  customer: { name: string; registrationNo: string | null; vatNo: string | null; address: string | null; contact: string | null; email: string | null };
  reseller: { territory: string | null; creditTermsDays: number | null } | null;
  deal: { reference: string; version: number; title: string };
  scenario: {
    type: 'SALE' | 'RENTAL' | 'CUSTOM';
    termMonths: number;
    units: number;
    monthlyTotal: number;
    installationFee: number;
    escalationPct: number;
    hardwareTotal: number;
    platformFeeAnnual: number;
    deposit: number;
    interestRatePct: number;
    instalmentSchedule: string | null;
    paymentTerms: string;
    productSchedule: { item: string; sku: string | null; quantity: number; unitPrice: number | null; monthlyFee: number | null }[];
  };
  msaReference: string | null;
}

/** Default map from common DraftSmith field keys to source paths; Admin can override per template. */
export const DEFAULT_FIELD_MAP: Record<string, string> = {
  CustomerName: 'customer.name',
  CustomerRegNo: 'customer.registrationNo',
  CustomerVatNo: 'customer.vatNo',
  CustomerAddress: 'customer.address',
  SignatoryName: 'input.SignatoryName',
  SignatoryCapacity: 'input.SignatoryCapacity',
  ProductSchedule: 'scenario.productSchedule',
  TermMonths: 'scenario.termMonths',
  StartDate: 'input.StartDate',
  EffectiveDate: 'input.StartDate',
  MonthlyFee: 'scenario.monthlyTotal',
  Escalation: 'scenario.escalationPct',
  InstallationFee: 'scenario.installationFee',
  OwnershipClause: 'default.true',
  PurchasePrice: 'scenario.hardwareTotal',
  UpfrontCharge: 'scenario.hardwareTotal',
  PlatformFee: 'scenario.platformFeeAnnual',
  PaymentTerms: 'scenario.paymentTerms',
  Deposit: 'scenario.deposit',
  InstalmentSchedule: 'scenario.instalmentSchedule',
  InterestRate: 'scenario.interestRatePct',
  Territory: 'reseller.territory',
  CreditTerms: 'reseller.creditTermsDays',
  PriceList: 'scenario.productSchedule',
  MsaReference: 'msa.reference',
  ServiceLevel: 'input.ServiceLevel',
  ResponseHours: 'input.ResponseHours',
  PilotUnits: 'scenario.units',
  PilotMonths: 'scenario.termMonths',
  SuccessCriteria: 'input.SuccessCriteria',
  DataCategories: 'default.Location data of tracked assets; names and contact details of customer staff who receive alerts',
  OriginalContractRef: 'input.OriginalContractRef',
};

export interface ResolvedField {
  key: string;
  label: string;
  type: TemplateField['type'];
  required: boolean;
  path: string | null;
  value: unknown;
  source: Source | null;
  /** Required and empty — blocks sending. */
  missing: boolean;
  /** Needs a value typed in the pre-flight review. */
  needsInput: boolean;
}

const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

export function resolvePath(path: string, ctx: AgreementContext, inputs: Record<string, unknown>): { value: unknown; source: Source } {
  if (path.startsWith('default.')) {
    const raw = path.slice('default.'.length);
    return { value: raw === 'true' ? true : raw === 'false' ? false : raw, source: 'Default' };
  }
  if (path.startsWith('input.')) return { value: inputs[path.slice(6)] ?? null, source: 'You' };
  const [root, key] = path.split('.') as [string, string];
  if (root === 'customer') return { value: ctx.customer[key as keyof AgreementContext['customer']] ?? null, source: 'Customer' };
  if (root === 'reseller') return { value: ctx.reseller ? (ctx.reseller[key as keyof NonNullable<AgreementContext['reseller']>] ?? null) : null, source: 'Customer' };
  if (root === 'msa') return { value: ctx.msaReference, source: 'Customer' };
  if (root === 'deal') return { value: ctx.deal[key as keyof AgreementContext['deal']] ?? null, source: 'Deal' };
  if (root === 'scenario') {
    const v = ctx.scenario[key as keyof AgreementContext['scenario']] ?? null;
    return { value: v, source: key === 'productSchedule' ? 'Catalogue' : 'Deal' };
  }
  return { value: null, source: 'Deal' };
}

export function resolveFields(fields: TemplateField[], fieldMap: Record<string, string>, ctx: AgreementContext, inputs: Record<string, unknown>): ResolvedField[] {
  return fields.map((f) => {
    const path = fieldMap[f.key] ?? DEFAULT_FIELD_MAP[f.key] ?? null;
    if (!path) return { key: f.key, label: f.label, type: f.type, required: f.required, path: null, value: inputs[f.key] ?? null, source: inputs[f.key] ? 'You' : null, missing: f.required && empty(inputs[f.key]), needsInput: true };
    const { value, source } = resolvePath(path, ctx, inputs);
    return { key: f.key, label: f.label, type: f.type, required: f.required, path, value, source: empty(value) ? null : source, missing: f.required && empty(value), needsInput: path.startsWith('input.') || (f.required && empty(value)) };
  });
}

/** Fields across a pack that the user must type in, de-duplicated by key (e.g. one signatory for all). */
export function inputsNeeded(packs: ResolvedField[][]): { key: string; label: string; type: TemplateField['type']; required: boolean }[] {
  const seen = new Map<string, { key: string; label: string; type: TemplateField['type']; required: boolean }>();
  for (const f of packs.flat()) {
    if (!f.needsInput) continue;
    const k = f.path?.startsWith('input.') ? f.path.slice(6) : f.key;
    const prev = seen.get(k);
    seen.set(k, { key: k, label: f.label, type: f.type, required: (prev?.required ?? false) || f.required });
  }
  return [...seen.values()];
}
