import Link from 'next/link';
import { Group, Row } from '@/components/ui/Grouped';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { SectionHeader } from './SectionHeader';

export async function ProductsSection() {
  await requirePermission('settings.view');
  const [active, inactive, resellerLists] = await Promise.all([prisma.product.count({ where: { active: true } }), prisma.product.count({ where: { active: false } }), prisma.resellerPriceList.count()]);
  return (
    <div className="space-y-8">
      <SectionHeader title="Products & Pricing" summary="Catalogue, list prices and reseller price lists." />
      <Group footer="List prices are edited in the catalogue. Reseller price lists arrive with reseller management (step 10a).">
        <Link href="/products" className="block hover:bg-surface-2">
          <Row label="Product catalogue" value={`${active} active${inactive ? ` · ${inactive} inactive` : ''} ›`} />
        </Link>
        <Row label="Reseller price lists" value={String(resellerLists)} />
      </Group>
    </div>
  );
}
