import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { SectionHeader } from './SectionHeader';

const CATEGORIES = [
  ['', 'Everything'],
  ['approval', 'Approvals'],
  ['deal', 'Deals'],
  ['scenario', 'Scenarios'],
  ['proposal', 'Proposals'],
  ['product', 'Products'],
  ['customer', 'Customers'],
  ['settings', 'Settings'],
  ['user', 'Users'],
  ['auth', 'Sign-ins & security'],
] as const;

const PAGE = 50;
const inputCls = 'min-h-11 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead text-label';

/** Searchable history of every change, approval, conversion and send (brief §3.1). */
export async function AuditSection({ q = '', category = '', page = 1 }: { q?: string; category?: string; page?: number }) {
  await requirePermission('audit.view');
  const where: Prisma.AuditLogWhereInput = {
    ...(category ? { action: { startsWith: `${category}.` } } : {}),
    ...(q
      ? { OR: [{ summary: { contains: q, mode: 'insensitive' } }, { actorLabel: { contains: q, mode: 'insensitive' } }, { action: { contains: q, mode: 'insensitive' } }] }
      : {}),
  };
  const [rows, total] = await Promise.all([prisma.auditLog.findMany({ where, orderBy: { at: 'desc' }, skip: (page - 1) * PAGE, take: PAGE }), prisma.auditLog.count({ where })]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const link = (p: number) => `/settings/audit?${new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category } : {}), page: String(p) })}`;

  return (
    <div className="space-y-6">
      <SectionHeader title="Audit Log" summary="Every change, approval, proposal and sign-in, newest first. Entries can’t be edited or deleted." />
      <form method="get" className="flex flex-wrap items-center gap-2" role="search">
        <label htmlFor="audit-q" className="sr-only">
          Search
        </label>
        <input id="audit-q" name="q" defaultValue={q} placeholder="Search who or what" className={`${inputCls} min-w-0 flex-1 basis-56`} />
        <label htmlFor="audit-cat" className="sr-only">
          Category
        </label>
        <select id="audit-cat" name="category" defaultValue={category} className={inputCls}>
          {CATEGORIES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button type="submit" className="min-h-11 rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text">
          Search
        </button>
        <span className="ml-auto text-footnote text-label-2">{total.toLocaleString('en-ZA')} entries</span>
      </form>

      <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
        {rows.length === 0 ? <p className="px-4 py-8 text-center text-subhead text-label-2">Nothing matches.</p> : null}
        <ul className="divide-y divide-separator">
          {rows.map((r) => (
            <li key={r.id} className="px-4 py-3">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-0.5 [&::-webkit-details-marker]:hidden">
                  <time dateTime={r.at.toISOString()} className="num w-36 shrink-0 text-footnote text-label-2">
                    {r.at.toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </time>
                  <span className="min-w-0 flex-1 text-subhead">
                    {r.summary}
                    <span className="block text-footnote text-label-2">
                      {r.actorLabel}
                      {r.viaAdvisor ? ' · via AI Advisor' : ''} · {r.action}
                      {r.ip ? ` · ${r.ip}` : ''}
                    </span>
                  </span>
                  {r.before || r.after ? <span className="text-footnote text-accent group-open:hidden">Details</span> : null}
                </summary>
                {r.before || r.after ? (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {r.before ? <Json title="Before" value={r.before} /> : null}
                    {r.after ? <Json title="After" value={r.after} /> : null}
                  </div>
                ) : null}
              </details>
            </li>
          ))}
        </ul>
      </div>
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between text-subhead">
          {page > 1 ? <Link href={link(page - 1)} className="min-h-11 px-2 py-2.5 text-accent">← Newer</Link> : <span />}
          <span className="text-label-2">
            Page {page} of {pages}
          </span>
          {page < pages ? <Link href={link(page + 1)} className="min-h-11 px-2 py-2.5 text-accent">Older →</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}

function Json({ title, value }: { title: string; value: unknown }) {
  return (
    <div className="min-w-0 rounded-[var(--radius-control)] bg-surface-2 p-3">
      <div className="mb-1 text-caption font-semibold text-label-2">{title}</div>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-caption">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}
