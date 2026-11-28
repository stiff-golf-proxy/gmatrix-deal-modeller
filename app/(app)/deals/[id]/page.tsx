import { notFound } from 'next/navigation';
import { DealWorkspace } from '@/components/deals/DealWorkspace';
import { canEditDeal, canViewDeal, LOCKED_STAGES, loadDeal, scenarioToDraft } from '@/lib/deals/repo';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { STAGE_LABEL, stageTone } from '@/lib/stages';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await prisma.deal.findUnique({ where: { id }, select: { reference: true, customer: { select: { companyName: true } } } });
  return { title: d ? `${d.customer?.companyName ?? 'Deal'} · ${d.reference}` : 'Deal' };
}

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const deal = await loadDeal(id);
  if (!deal || !canViewDeal(user, deal)) notFound();

  const [products, rules] = await Promise.all([prisma.product.findMany({ where: { active: true }, orderBy: { name: 'asc' } }), getSetting('approvalRules')]);
  const catalogue = products.map((p) => ({ id: p.id, name: p.name, sku: p.sku, unitCost: Number(p.unitCost), defaultSalePrice: Number(p.defaultSalePrice), defaultMonthlyFee: Number(p.defaultMonthlyFee), defaultPlatformFee: Number(p.defaultPlatformFee) }));
  const scenarios = deal.scenarios.map(scenarioToDraft);
  const selected = deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
  const editable = canEditDeal(user, deal);
  const lockedReason = !editable ? ((LOCKED_STAGES as readonly string[]).includes(deal.stage) ? `Locked — ${STAGE_LABEL[deal.stage].toLowerCase()}` : 'View only — owned by ' + deal.owner.name) : undefined;

  return (
    <DealWorkspace
      deal={{ id: deal.id, reference: deal.reference, title: deal.title, customerName: deal.customer?.companyName ?? deal.reseller?.registeredName ?? 'No customer', stageLabel: STAGE_LABEL[deal.stage], stageTone: stageTone(deal.stage), ownerName: deal.owner.name }}
      scenarios={scenarios}
      selectedId={selected?.id ?? ''}
      catalogue={catalogue}
      rules={{ minGrossMarginPct: rules.minGrossMarginPct, maxPeakCash: rules.maxPeakCash, tcvThreshold: rules.tcvThreshold }}
      editable={editable}
      lockedReason={lockedReason}
    />
  );
}
