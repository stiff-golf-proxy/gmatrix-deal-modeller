import 'server-only';
import { prisma } from '@/lib/db';
import type { TemplateField } from '@/lib/integrations/draftsmith/types';
import { resellerAgreementFields } from './agreement';

/** The reseller agreement as it would be sent: template + fields from the record. Callers check access. */
export async function loadAgreementDraft(resellerId: string) {
  const r = await prisma.reseller.findUnique({ where: { id: resellerId }, include: { contacts: true, priceLists: { include: { items: { include: { product: true } } }, orderBy: { effectiveFrom: 'desc' } } } });
  const template = await prisma.agreementTemplate.findFirst({ where: { type: 'reseller_supply', active: true } });
  if (!r || !template) return { r, template, fields: [] };
  const today = new Date();
  const pl = r.priceLists.find((p) => p.effectiveFrom <= today && (!p.effectiveTo || p.effectiveTo >= today)) ?? null;
  const n = (d: { toString(): string } | null) => (d === null ? null : Number(d));
  const fields = resellerAgreementFields(template.fieldSchema as unknown as TemplateField[], {
    ...r,
    creditLimit: n(r.creditLimit),
    annuityTargetMrr: n(r.annuityTargetMrr),
    agreementStart: r.agreementStart?.toISOString().slice(0, 10) ?? null,
    agreementEnd: r.agreementEnd?.toISOString().slice(0, 10) ?? null,
    priceList: pl ? { name: pl.name, hardwareDiscountPct: pl.hardwareDiscountPct, items: pl.items.map((i) => ({ item: i.product.name, sku: i.product.sku, wholesalePrice: n(i.wholesalePrice), monthlyServiceFee: n(i.monthlyServiceFee), monthlyRentalFee: n(i.monthlyRentalFee) })) } : null,
  });
  return { r, template, fields };
}

