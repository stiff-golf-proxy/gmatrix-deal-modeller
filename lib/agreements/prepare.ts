import 'server-only';
import type { DealAgreement, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { canViewDeal, loadDeal, scenarioToDraft } from '@/lib/deals/repo';
import { toEngineInput } from '@/lib/deals/scenario';
import { runScenario } from '@/lib/engine';
import { formatRand } from '@/lib/format';
import type { TemplateField } from '@/lib/integrations/draftsmith';
import type { CurrentUser } from '@/lib/session';
import { inputsNeeded, resolveFields, type AgreementContext, type ResolvedField } from './fields';
import { selectAgreements, type Condition, type DealFacts, type Feature, type Rule, type Structure } from './rules';

export interface AgreementSetup {
  inputs: Record<string, string>;
  add: string[]; // template ids added by the user
  remove: string[]; // template ids removed by the user
  overrideReason: string;
}

export const EMPTY_SETUP: AgreementSetup = { inputs: {}, add: [], remove: [], overrideReason: '' };

export interface PackItem {
  templateId: string;
  draftsmithTemplateId: string;
  name: string;
  reason: string;
  overridden: boolean;
  fields: ResolvedField[];
  existing: Pick<DealAgreement, 'status' | 'draftsmithContractId'> | null;
}

const STRUCTURE_LABEL: Record<Structure, string> = { SALE: 'outright sale', RENTAL: 'rental / monitored service', INSTALMENT: 'instalment sale', HYBRID: 'hybrid (upfront hardware plus service fee)', PILOT: 'pilot' };

/**
 * Everything the pre-flight review shows (brief §10.1): deal facts, the agreement pack chosen by the
 * rules (plus user overrides), every field with its value and source, what's missing, and whether
 * the deal is cleared to send.
 */
export async function prepareAgreementPack(dealId: string, user: CurrentUser) {
  const deal = await loadDeal(dealId);
  if (!deal || !canViewDeal(user, deal)) return null;
  const selectedRow = deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
  if (!selectedRow) return { deal, error: 'This deal has no scenario yet.' as const };
  const draft = scenarioToDraft(selectedRow);
  let result;
  try {
    result = runScenario(toEngineInput(draft));
  } catch (e) {
    return { deal, error: (e instanceof Error ? e.message : 'The selected scenario can’t be calculated.') as string };
  }

  const [templates, ruleRows, partyAgreements, existing] = await Promise.all([
    prisma.agreementTemplate.findMany({ orderBy: { name: 'asc' } }),
    prisma.agreementRule.findMany({ where: { current: true } }),
    prisma.partyAgreement.findMany({ where: { OR: [{ customerId: deal.customerId ?? '__none__' }, { resellerId: deal.resellerId ?? '__none__' }], status: 'signed' } }),
    prisma.dealAgreement.findMany({ where: { dealId, dealVersion: deal.version } }),
  ]);
  const setup: AgreementSetup = { ...EMPTY_SETUP, ...((deal.agreementSetup as Partial<AgreementSetup> | null) ?? {}) };

  const structure: Structure =
    draft.type === 'SALE' ? 'SALE' : draft.type === 'RENTAL' ? 'RENTAL' : draft.custom.instalments > 0 ? 'INSTALMENT' : 'HYBRID';
  const msa = partyAgreements.find((a) => a.templateType === 'msa');
  const facts: DealFacts = {
    structure,
    channel: deal.channel,
    customerType: deal.channel === 'RESELLER' ? 'RESELLER' : 'COMPANY',
    hasSignedMsa: !!msa,
    hasSignedResellerAgreement: partyAgreements.some((a) => a.templateType === 'reseller_supply'),
    dealValue: result.tcv,
    termMonths: draft.termMonths,
    products: draft.lines.map((l) => l.productId).filter((x): x is string => !!x),
    features: deal.features.filter((f): f is Feature => f === 'SLA' || f === 'PERSONAL_DATA'),
  };

  const rules: Rule[] = ruleRows.map((r) => ({ id: r.id, priority: r.priority, description: r.description, conditions: r.conditions as unknown as Condition[], templateIds: r.templateIds, mode: r.mode === 'replace' ? 'replace' : 'include', active: r.active }));
  const byId = new Map(templates.map((t) => [t.id, t]));
  const selection = selectAgreements(facts, rules, (id) => byId.get(id)?.name ?? 'Unknown template');

  // Apply user overrides (logged when sent).
  const chosen = selection.agreements.filter((a) => !setup.remove.includes(a.templateId) && byId.get(a.templateId)?.active);
  for (const id of setup.add) if (!chosen.some((a) => a.templateId === id) && byId.get(id)?.active) chosen.push({ templateId: id, ruleId: 'manual', reason: `${byId.get(id)!.name} — added by you.` });

  const products = await prisma.product.findMany({ where: { id: { in: draft.lines.map((l) => l.productId).filter((x): x is string => !!x) } }, select: { id: true, sku: true } });
  const c = deal.customer;
  const ctx: AgreementContext = {
    customer: c
      ? { name: c.companyName, registrationNo: c.registrationNo, vatNo: c.vatNo, address: c.physicalAddress, contact: c.contactPerson, email: c.email }
      : { name: deal.reseller?.registeredName ?? '', registrationNo: deal.reseller?.registrationNo ?? null, vatNo: deal.reseller?.vatNo ?? null, address: deal.reseller?.physicalAddress ?? null, contact: null, email: null },
    reseller: deal.reseller ? { territory: deal.reseller.territory, creditTermsDays: deal.reseller.creditTermsDays } : null,
    deal: { reference: deal.reference, version: deal.version, title: deal.title },
    scenario: {
      type: draft.type,
      termMonths: draft.termMonths,
      units: result.units,
      monthlyTotal: draft.type === 'SALE' ? 0 : result.mrr,
      installationFee: draft.installationFee,
      escalationPct: draft.type === 'SALE' ? 0 : draft.escalationPct,
      hardwareTotal: draft.type === 'RENTAL' ? 0 : draft.lines.reduce((s, l) => s + l.quantity * l.unitSalePrice, 0),
      platformFeeAnnual: draft.type === 'SALE' ? draft.platformFeeAnnual : 0,
      deposit: draft.type === 'CUSTOM' ? draft.lines.reduce((s, l) => s + l.quantity * l.unitSalePrice, 0) * (draft.custom.depositPct / 100) : 0,
      interestRatePct: draft.type === 'CUSTOM' ? draft.custom.annualRatePct : 0,
      instalmentSchedule: draft.type === 'CUSTOM' ? `${draft.custom.instalments} instalments every ${draft.custom.frequencyMonths} month(s)${draft.custom.deferredStartMonths ? `, starting after ${draft.custom.deferredStartMonths} months` : ''}` : null,
      paymentTerms: draft.type === 'SALE' ? (draft.salePaymentMonth ? `${draft.salePaymentMonth * 30} days from invoice` : 'On delivery') : draft.billingTiming === 'ADVANCE' ? 'Monthly in advance' : 'Monthly in arrears',
      productSchedule: draft.lines.filter((l) => l.quantity > 0).map((l) => ({ item: l.description, sku: products.find((p) => p.id === l.productId)?.sku ?? null, quantity: l.quantity, unitPrice: draft.type === 'RENTAL' ? null : l.unitSalePrice, monthlyFee: draft.type === 'SALE' ? null : l.monthlyFee })),
    },
    msaReference: msa?.draftsmithContractId ?? null,
  };

  // A new customer's order schedule hangs off the MSA in the same pack, which has no DraftSmith
  // reference yet — point to it by the shared pack reference instead.
  if (!ctx.msaReference && chosen.some((a) => byId.get(a.templateId)?.type === 'msa')) {
    ctx.msaReference = `Master Services Agreement in pack ${deal.reference}-v${deal.version}`;
  }

  const pack: PackItem[] = chosen.map((a) => {
    const t = byId.get(a.templateId)!;
    const fields = resolveFields(t.fieldSchema as unknown as TemplateField[], (t.fieldMap as Record<string, string>) ?? {}, ctx, setup.inputs);
    const prev = existing.find((e) => e.templateId === t.id) ?? null;
    return { templateId: t.id, draftsmithTemplateId: t.draftsmithTemplateId, name: t.name, reason: a.reason, overridden: a.ruleId === 'manual', fields, existing: prev ? { status: prev.status, draftsmithContractId: prev.draftsmithContractId } : null };
  });

  const missing = pack.flatMap((p) => p.fields.filter((f) => f.missing).map((f) => ({ template: p.name, field: f.label, key: f.key })));
  const summary = `${draft.termMonths}-month ${STRUCTURE_LABEL[structure]} of ${result.units} unit${result.units === 1 ? '' : 's'} to ${ctx.customer.name}${draft.type === 'SALE' ? ` for ${formatRand(ctx.scenario.hardwareTotal)}` : ` at ${formatRand(result.mrr)} a month`}${draft.installationFee ? `, ${formatRand(draft.installationFee)} installation` : ''}${draft.escalationPct && draft.type !== 'SALE' ? `, ${draft.escalationPct}% annual escalation` : ''}.`;
  // Defence in depth: the approval must be for exactly this version of the deal.
  const approvedThisVersion = deal.stage === 'APPROVED' ? await prisma.approval.findFirst({ where: { dealId: deal.id, dealVersion: deal.version, status: 'APPROVED' } }) : null;
  const blockers = [
    ...(deal.stage === 'APPROVED' && !approvedThisVersion ? ['This version has no approval on record. Submit it for approval again.'] : []),
    ...(deal.stage !== 'APPROVED' ? [deal.stage === 'AWAITING_APPROVAL' ? 'Waiting for Management approval.' : 'Submit the deal for approval first (deals within every limit are approved immediately).'] : []),
    ...(pack.length === 0 ? ['No agreements selected. Add at least one, or ask an Admin to add a rule that covers this deal.'] : []),
    ...(missing.length ? [`${missing.length} required field${missing.length === 1 ? ' is' : 's are'} empty.`] : []),
  ];
  const alreadySent = existing.length > 0 && existing.every((e) => e.status !== 'pending' && e.status !== 'failed');

  return {
    deal,
    facts,
    selection,
    pack,
    inputs: inputsNeeded(pack.map((p) => p.fields)),
    setup,
    templates: templates.filter((t) => t.active).map((t) => ({ id: t.id, name: t.name, type: t.type })),
    summary,
    missing,
    blockers,
    alreadySent,
    legalReview: [] as string[],
  };
}

export type PreparedPack = Exclude<Awaited<ReturnType<typeof prepareAgreementPack>>, null | { error: string }>;

export function setupJson(s: AgreementSetup): Prisma.InputJsonValue {
  return s as unknown as Prisma.InputJsonValue;
}
