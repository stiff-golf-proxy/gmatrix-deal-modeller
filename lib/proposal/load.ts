import 'server-only';
import { canViewDeal, loadDeal, scenarioToDraft } from '@/lib/deals/repo';
import type { CurrentUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { parseProgramme, type ProgrammeInput } from '@/lib/programme';
import { buildProposal, defaultProposalSettings, proposalSettingsSchema, type ProposalSettings } from './model';

/** Everything needed to show or print a deal's proposal, after the permission check. */
export async function loadProposal(dealId: string, user: CurrentUser) {
  const deal = await loadDeal(dealId);
  if (!deal || !canViewDeal(user, deal)) return null;
  const [assumptions, branding] = await Promise.all([getSetting('assumptions'), getSetting('branding')]);
  const stored = proposalSettingsSchema.safeParse(deal.proposal);
  const settings: ProposalSettings = stored.success ? stored.data : defaultProposalSettings(assumptions.proposalValidityDays);
  const scenarios = deal.scenarios.map(scenarioToDraft);
  const selected = deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
  let programme: ProgrammeInput | null = null;
  try {
    programme = deal.programme ? parseProgramme(deal.programme) : null;
  } catch {
    programme = null; // the model page explains what's wrong with it
  }
  const c = deal.customer;
  const model = buildProposal({
    reference: deal.reference,
    title: deal.title,
    companyName: branding.companyName,
    customer: c
      ? { name: c.companyName, contact: c.contactPerson, address: c.physicalAddress, registrationNo: c.registrationNo }
      : { name: deal.reseller?.tradingName ?? deal.reseller?.registeredName ?? 'Customer', contact: null, address: deal.reseller?.physicalAddress ?? null, registrationNo: deal.reseller?.registrationNo ?? null },
    scenarios,
    selectedId: selected?.id ?? '',
    settings,
    vatRatePct: assumptions.vatRatePct,
    today: new Date(),
    programme,
  });
  return { deal, programme, settings, scenarios, selectedId: selected?.id ?? '', model, vatRatePct: assumptions.vatRatePct, brandingLogoKey: branding.logoKey };
}
