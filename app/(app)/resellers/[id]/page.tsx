import { notFound } from 'next/navigation';
import { ResellerProfile } from '@/components/resellers/ResellerProfile';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { loadInsights } from '@/lib/insights/data';
import { loadResellerPerformance } from '@/lib/insights/resellers';
import { mockAllowed } from '@/lib/integrations/draftsmith';
import { canEditReseller, resellerName, resellerScope } from '@/lib/resellers/access';
import { agreementState, expiryState } from '@/lib/resellers/agreement';
import { loadAgreementDraft } from '@/lib/resellers/agreement-data';
import { PERIODS, type PeriodKey } from '@/lib/resellers/performance';
import { requireUser } from '@/lib/session';
import { STAGE_LABEL, stageTone } from '@/lib/stages';

const TABS = ['performance', 'details', 'prices', 'documents', 'deals', 'notes'] as const;
export type ProfileTab = (typeof TABS)[number];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const r = await prisma.reseller.findFirst({ where: { id: (await params).id, ...resellerScope(user) }, select: { registeredName: true, tradingName: true } });
  return { title: r ? resellerName(r) : 'Reseller' };
}

const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const num = (d: { toString(): string } | null) => (d === null ? null : Number(d));

export default async function ResellerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; period?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as ProfileTab) : 'performance';
  const period = (PERIODS.some((p) => p.key === sp.period) ? sp.period : '12m') as PeriodKey;

  const r = await prisma.reseller.findFirst({
    where: { id, ...resellerScope(user) },
    include: {
      accountManager: { select: { id: true, name: true } },
      contacts: { orderBy: [{ isDirector: 'desc' }, { name: 'asc' }] },
      documents: { orderBy: { createdAt: 'desc' } },
      priceLists: { include: { items: true }, orderBy: { effectiveFrom: 'desc' } },
      notes: { orderBy: { createdAt: 'desc' }, take: 100 },
    },
  });
  if (!r) notFound();
  const editable = canEditReseller(user, r);

  const [perf, deals, products, users, agreement, authors] = await Promise.all([
    loadResellerPerformance(user, period, r.id),
    loadInsights({ channel: 'RESELLER', resellerId: r.id }),
    prisma.product.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }] }),
    can(user.role, 'resellers.viewAll') ? prisma.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }) : Promise.resolve([]),
    loadAgreementDraft(r.id),
    prisma.user.findMany({ where: { id: { in: r.notes.map((n) => n.authorId).filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
  ]);
  const today = new Date();
  const priceListInForce = r.priceLists.find((p) => p.effectiveFrom <= today && (!p.effectiveTo || p.effectiveTo >= today)) ?? null;

  return (
    <ResellerProfile
      tab={tab}
      period={period}
      editable={editable}
      canAssign={can(user.role, 'resellers.viewAll')}
      canSendToDraftSmith={can(user.role, 'deals.pushToDraftSmith') && editable}
      mockDraftSmith={mockAllowed()}
      reseller={{
        id: r.id,
        name: resellerName(r),
        registeredName: r.registeredName,
        tradingName: r.tradingName,
        registrationNo: r.registrationNo,
        vatNo: r.vatNo,
        bbbeeLevel: r.bbbeeLevel,
        bbbeeExpiry: iso(r.bbbeeExpiry),
        physicalAddress: r.physicalAddress,
        postalAddress: r.postalAddress,
        region: r.region,
        country: r.country,
        city: r.city,
        website: r.website,
        latitude: r.latitude,
        longitude: r.longitude,
        status: r.status,
        creditTermsDays: r.creditTermsDays,
        creditLimit: num(r.creditLimit),
        territory: r.territory,
        exclusivity: r.exclusivity,
        volumeTargetUnits: r.volumeTargetUnits,
        annuityTargetMrr: num(r.annuityTargetMrr),
        agreementStart: iso(r.agreementStart),
        agreementEnd: iso(r.agreementEnd),
        renewalDate: iso(r.renewalDate),
        accountManagerId: r.accountManager?.id ?? null,
        accountManager: r.accountManager?.name ?? null,
        agreementState: agreementState(r.agreementEnd),
      }}
      contacts={r.contacts.map((c) => ({ id: c.id, name: c.name, role: c.role, email: c.email, phone: c.phone, isDirector: c.isDirector }))}
      documents={r.documents.map((d) => ({ id: d.id, type: d.type, fileName: d.fileName, expiresAt: iso(d.expiresAt), status: d.status, fromDraftSmith: !!d.draftsmithContractId, stored: !d.fileKey.startsWith('unstored/') && !d.fileKey.startsWith('draftsmith:'), expiry: expiryState(d.expiresAt), createdAt: d.createdAt.toISOString() }))}
      priceLists={r.priceLists.map((p) => ({ id: p.id, name: p.name, hardwareDiscountPct: p.hardwareDiscountPct, effectiveFrom: iso(p.effectiveFrom)!, effectiveTo: iso(p.effectiveTo), inForce: p.id === priceListInForce?.id, items: p.items.map((i) => ({ productId: i.productId, wholesalePrice: num(i.wholesalePrice), monthlyServiceFee: num(i.monthlyServiceFee), monthlyRentalFee: num(i.monthlyRentalFee) })) }))}
      products={products.map((p) => ({ id: p.id, name: p.name, sku: p.sku, active: p.active, listPrice: Number(p.defaultSalePrice), listMonthly: Number(p.defaultMonthlyFee), listPlatformAnnual: Number(p.defaultPlatformFee) }))}
      notes={r.notes.map((n) => ({ id: n.id, kind: n.kind, body: n.body, author: authors.find((a) => a.id === n.authorId)?.name ?? 'Someone', createdAt: n.createdAt.toISOString() }))}
      users={users}
      perf={perf.rows[0]!}
      deals={deals.map((i) => ({ id: i.deal.id, reference: i.deal.reference, title: i.deal.title, endUser: i.deal.endUserReference, stage: STAGE_LABEL[i.deal.stage], stageTone: stageTone(i.deal.stage), owner: i.deal.owner.name, structure: i.structure, hardware: i.hardware, mrr: i.mrr, tcv: i.tcv, modelled: i.modelled, updatedAt: i.deal.updatedAt.toISOString() }))}
      agreement={{ templateName: agreement.template?.name ?? null, fields: agreement.fields.map((f) => ({ key: f.key, label: f.label, missing: f.missing, filled: f.value !== null && f.value !== '' })) }}
    />
  );
}
