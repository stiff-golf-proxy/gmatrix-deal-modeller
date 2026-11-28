import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { EditCustomerButton } from '@/components/catalogue/EditCustomerButton';
import { PageHeader } from '@/components/shell/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Group, Row } from '@/components/ui/Grouped';
import { can } from '@/lib/auth/permissions';
import { missingForContract, selectedMrr } from '@/lib/customers';
import { prisma } from '@/lib/db';
import { formatRand } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { SCENARIO_LABEL, STAGE_LABEL, stageTone } from '@/lib/stages';

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const viewAll = can(user.role, 'deals.viewAll');
  const c = await prisma.customer.findUnique({
    where: { id },
    include: {
      deals: {
        where: { isCurrentVersion: true, ...(viewAll ? {} : { ownerId: user.id }) },
        orderBy: { updatedAt: 'desc' },
        include: { owner: { select: { name: true } }, scenarios: { select: { selected: true, type: true, termMonths: true, results: true } } },
      },
      agreementsInForce: true,
    },
  });
  if (!c) notFound();
  const missing = missingForContract(c);
  const data = { id: c.id, companyName: c.companyName, registrationNo: c.registrationNo, vatNo: c.vatNo, contactPerson: c.contactPerson, email: c.email, phone: c.phone, physicalAddress: c.physicalAddress };

  return (
    <>
      <PageHeader
        width="max-w-4xl"
        back={{ href: '/customers', label: 'Customers' }}
        title={c.companyName}
        subtitle={missing.length ? <Badge tone="caution">Needs {missing.join(', ')} before a contract</Badge> : <Badge tone="positive">Ready for contracts</Badge>}
        actions={
          <>
            {can(user.role, 'customers.edit') ? <EditCustomerButton customer={data} /> : null}
            <Link href={`/deals?customer=${c.id}`} className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text hover:bg-accent-hover">
              New deal
            </Link>
          </>
        }
      />
      <div className="mx-auto grid max-w-4xl gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-8">
          <Group header="Company">
            <Row label="Registration no." value={c.registrationNo ?? '—'} />
            <Row label="VAT no." value={c.vatNo ?? '—'} />
            <Row label="Address" value={c.physicalAddress ?? '—'} />
          </Group>
          <Group header="Main contact">
            <Row label="Name" value={c.contactPerson ?? '—'} />
            <Row label="Email" value={c.email ?? '—'} />
            <Row label="Phone" value={c.phone ?? '—'} />
          </Group>
          <Group header="Agreements in force" footer="Signed agreements come from DraftSmith, so the right documents are issued — for example an order schedule under an existing MSA.">
            {c.agreementsInForce.length === 0 ? <Row label="None yet" value="" /> : c.agreementsInForce.map((a) => <Row key={a.id} label={a.templateType.toUpperCase()} value={a.status} />)}
          </Group>
        </div>
        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Deals</h2>
          <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
            {c.deals.length === 0 ? (
              <p className="px-4 py-8 text-center text-subhead text-label-2">No deals with {c.companyName} yet.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {c.deals.map((d) => {
                  const s = d.scenarios.find((x) => x.selected) ?? d.scenarios[0];
                  const tcv = (s?.results as { tcv?: number } | null)?.tcv ?? 0;
                  return (
                    <li key={d.id}>
                      <Link href={`/deals/${d.id}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium">{d.title}</span>
                        <span className="block truncate text-footnote text-label-2">
                          {d.reference} · {s ? `${SCENARIO_LABEL[s.type]} ${s.termMonths}m` : 'Not modelled'} · {d.owner.name}
                        </span>
                        <Badge tone={stageTone(d.stage)} className="mt-1.5">
                          {STAGE_LABEL[d.stage]}
                        </Badge>
                      </span>
                      <span className="num text-right text-subhead">
                        {formatRand(selectedMrr(d.scenarios))}
                        <span className="block text-caption text-label-2">/ month · TCV {formatRand(tcv)}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-label-3" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
