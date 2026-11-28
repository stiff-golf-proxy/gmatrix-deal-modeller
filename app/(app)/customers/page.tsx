import { CustomerList } from '@/components/catalogue/CustomerList';
import { PageHeader } from '@/components/shell/PageHeader';
import { can } from '@/lib/auth/permissions';
import { missingForContract, OPEN_STAGES, selectedMrr } from '@/lib/customers';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Customers' };

export default async function CustomersPage() {
  const user = await requireUser();
  const viewAll = can(user.role, 'deals.viewAll');
  const rows = await prisma.customer.findMany({
    orderBy: { companyName: 'asc' },
    include: {
      deals: {
        where: { isCurrentVersion: true, ...(viewAll ? {} : { ownerId: user.id }) },
        select: { stage: true, scenarios: { select: { selected: true, results: true } } },
      },
    },
  });
  const customers = rows.map((c) => ({
    id: c.id,
    companyName: c.companyName,
    contactPerson: c.contactPerson,
    registrationNo: c.registrationNo,
    openDeals: c.deals.filter((d) => (OPEN_STAGES as readonly string[]).includes(d.stage)).length,
    signedMrr: c.deals.filter((d) => d.stage === 'SIGNED').reduce((s, d) => s + selectedMrr(d.scenarios), 0),
    missingForContract: missingForContract(c),
  }));
  return (
    <>
      <PageHeader width="max-w-4xl" title="Customers" subtitle={`${customers.length} ${customers.length === 1 ? 'customer' : 'customers'}`} />
      <div className="mx-auto max-w-4xl">
        <CustomerList customers={customers} canEdit={can(user.role, 'customers.edit')} />
      </div>
    </>
  );
}
