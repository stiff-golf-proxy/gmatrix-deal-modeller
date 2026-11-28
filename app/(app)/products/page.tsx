import { ProductCatalogue } from '@/components/catalogue/ProductCatalogue';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Products' };

export default async function ProductsPage() {
  const user = await requireUser();
  const rows = await prisma.product.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }], include: { _count: { select: { dealLines: true } } } });
  const products = rows.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    description: p.description,
    aliases: p.aliases,
    unitCost: Number(p.unitCost),
    defaultSalePrice: Number(p.defaultSalePrice),
    defaultMonthlyFee: Number(p.defaultMonthlyFee),
    defaultPlatformFee: Number(p.defaultPlatformFee),
    active: p.active,
    dealLines: p._count.dealLines,
  }));
  const active = products.filter((p) => p.active).length;
  return (
    <>
      <PageHeader width="max-w-6xl" title="Products" subtitle={`${active} active ${active === 1 ? 'product' : 'products'} · prices excl. VAT`} />
      <div className="mx-auto max-w-6xl">
        <ProductCatalogue products={products} editable={can(user.role, 'products.edit')} />
      </div>
    </>
  );
}
