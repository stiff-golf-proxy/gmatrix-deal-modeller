import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/components/ui/cn';
import { DEFAULT_FIELD_MAP } from '@/lib/agreements/fields';
import { prepareAgreementPack } from '@/lib/agreements/prepare';
import { describeConditions, type Condition } from '@/lib/agreements/rules';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import type { TemplateField } from '@/lib/integrations/draftsmith';
import { requirePermission } from '@/lib/session';
import { ActiveSwitch, SyncButton } from './AgreementsClient';
import { SectionHeader } from './SectionHeader';

const TABS = [
  ['library', 'Library'],
  ['rules', 'Selection Rules'],
  ['mapping', 'Field Mapping'],
] as const;

export async function AgreementsSection({ tab = 'library', testDeal, template }: { tab?: string; testDeal?: string; template?: string }) {
  const me = await requirePermission('settings.view');
  const editable = can(me.role, 'settings.edit');
  const templates = await prisma.agreementTemplate.findMany({ orderBy: { name: 'asc' } });
  const nameOf = (id: string) => templates.find((t) => t.id === id)?.name ?? 'Unknown template';

  return (
    <div className="space-y-6">
      <SectionHeader title="Agreements" summary="Which DraftSmith agreements a deal needs, and how deal data fills them." />
      <nav aria-label="Agreements" className="inline-flex rounded-[9px] bg-surface-2 p-0.5">
        {TABS.map(([v, l]) => (
          <Link key={v} href={`/settings/agreements?tab=${v}`} aria-current={tab === v ? 'page' : undefined} className={cn('min-h-11 rounded-[7px] px-4 py-2.5 text-subhead font-medium', tab === v && 'bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12)]')}>
            {l}
          </Link>
        ))}
      </nav>

      {tab === 'library' ? (
        <>
          {editable ? <SyncButton /> : null}
          <ul className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {templates.map((t) => {
              const fields = t.fieldSchema as unknown as TemplateField[];
              const map = (t.fieldMap as Record<string, string>) ?? {};
              const unmapped = fields.filter((f) => f.required && !map[f.key] && !DEFAULT_FIELD_MAP[f.key]).length;
              return (
                <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-body">
                      {t.name}
                      {!t.active ? <Badge>Inactive</Badge> : null}
                      {unmapped ? <Badge tone="negative">{unmapped} unmapped</Badge> : null}
                    </span>
                    <span className="block text-footnote text-label-2">
                      {t.type.replace(/_/g, ' ')} · {t.status} · {fields.length} fields · synced {t.lastSyncedAt ? t.lastSyncedAt.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) : 'never'}
                    </span>
                  </span>
                  <ActiveSwitch id={t.id} active={t.active} kind="template" label={t.name} editable={editable} />
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      {tab === 'rules' ? <RulesTab editable={editable} nameOf={nameOf} testDeal={testDeal} /> : null}

      {tab === 'mapping' ? (
        <MappingTab templates={templates.map((t) => ({ id: t.id, name: t.name, fields: t.fieldSchema as unknown as TemplateField[], map: (t.fieldMap as Record<string, string>) ?? {} }))} selected={template} />
      ) : null}
    </div>
  );
}

async function RulesTab({ editable, nameOf, testDeal }: { editable: boolean; nameOf: (id: string) => string; testDeal?: string }) {
  const me = await requirePermission('settings.view');
  const rules = await prisma.agreementRule.findMany({ where: { current: true }, orderBy: { priority: 'asc' } });
  const deals = await prisma.deal.findMany({ where: { isCurrentVersion: true }, orderBy: { updatedAt: 'desc' }, take: 50, select: { id: true, reference: true, title: true, customer: { select: { companyName: true } } } });
  const test = testDeal ? await prepareAgreementPack(testDeal, me) : null;
  return (
    <div className="space-y-6">
      <ol className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
        {rules.map((r) => (
          <li key={r.id} className="flex items-start gap-3 px-4 py-3">
            <span className="num mt-0.5 w-8 shrink-0 text-footnote text-label-2">{r.priority}</span>
            <span className="min-w-0 flex-1 text-subhead">
              <span className={cn(!r.active && 'text-label-2 line-through')}>
                <span className="text-label-2">When</span> {describeConditions(r.conditions as unknown as Condition[])} <span className="text-label-2">then {r.mode === 'replace' ? 'use only' : 'include'}</span> {r.templateIds.map(nameOf).join(' + ')}
              </span>
              <span className="block text-caption text-label-2">version {r.version}</span>
            </span>
            <ActiveSwitch id={r.id} active={r.active} kind="rule" label={r.description} editable={editable} />
          </li>
        ))}
      </ol>
      <p className="px-1 text-footnote text-label-2">Rules run in priority order. “Use only” stops at that rule. Every change is versioned and logged. Adding and editing conditions in the app comes with the next update; until then new rules are added by your administrator.</p>

      <section className="space-y-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
        <h3 className="text-headline font-semibold">Test the rules</h3>
        <form method="get" className="flex flex-wrap gap-2">
          <input type="hidden" name="tab" value="rules" />
          <label htmlFor="testDeal" className="sr-only">
            Deal
          </label>
          <select id="testDeal" name="testDeal" defaultValue={testDeal ?? ''} className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead">
            <option value="" disabled>
              Choose a deal
            </option>
            {deals.map((d) => (
              <option key={d.id} value={d.id}>
                {d.customer?.companyName ?? d.title} · {d.reference}
              </option>
            ))}
          </select>
          <button className="min-h-11 rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text">Test</button>
        </form>
        {test && !('error' in test) ? (
          <div className="space-y-2">
            <p className="text-footnote text-label-2">
              {test.facts.structure.toLowerCase()} · {test.facts.channel.toLowerCase()} · MSA on file: {test.facts.hasSignedMsa ? 'yes' : 'no'} · features: {test.facts.features.join(', ') || 'none'}
            </p>
            {test.selection.uncovered ? (
              <p className="rounded-[var(--radius-control)] bg-caution-soft px-3 py-2 text-subhead">No rule covers this deal — a rule is missing.</p>
            ) : (
              <ul className="space-y-1 text-subhead">
                {test.selection.agreements.map((a) => (
                  <li key={a.templateId}>
                    <strong className="font-semibold">{a.reason.split(' — ')[0]}</strong> <span className="text-label-2">— {a.reason.split(' — ')[1]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : test && 'error' in test ? (
          <p className="text-subhead text-label-2">{test.error}</p>
        ) : null}
      </section>
    </div>
  );
}

function MappingTab({ templates, selected }: { templates: { id: string; name: string; fields: TemplateField[]; map: Record<string, string> }[]; selected?: string }) {
  const t = templates.find((x) => x.id === selected) ?? templates[0];
  if (!t) return <p className="text-subhead text-label-2">No templates yet. Sync from DraftSmith first.</p>;
  return (
    <div className="space-y-4">
      <form method="get" className="flex flex-wrap gap-2">
        <input type="hidden" name="tab" value="mapping" />
        <label htmlFor="template" className="sr-only">
          Template
        </label>
        <select id="template" name="template" defaultValue={t.id} className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead">
          {templates.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <button className="min-h-11 rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text">Show</button>
      </form>
      <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[520px] text-subhead">
          <caption className="sr-only">Field mapping for {t.name}</caption>
          <thead>
            <tr className="border-b border-separator text-footnote text-label-2">
              <th scope="col" className="px-4 py-2.5 text-left font-medium">
                DraftSmith field
              </th>
              <th scope="col" className="px-4 py-2.5 text-left font-medium">
                Filled from
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {t.fields.map((f) => {
              const path = t.map[f.key] ?? DEFAULT_FIELD_MAP[f.key];
              const unmapped = !path;
              return (
                <tr key={f.key} className={cn(unmapped && f.required && 'bg-negative-soft')}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    <code className="text-footnote">{f.key}</code>
                    {f.required ? <span className="text-negative"> *</span> : null}
                    <span className="block text-caption text-label-2">{f.label}</span>
                  </th>
                  <td className={cn('px-4 py-2', unmapped && f.required && 'text-negative')}>
                    {unmapped ? (f.required ? 'Not mapped — asked for in the pre-flight review' : 'Not mapped (optional)') : path.startsWith('input.') ? 'Typed in during the pre-flight review' : path.startsWith('default.') ? `Default: ${path.slice(8)}` : <code className="text-footnote">{path}</code>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-1 text-footnote text-label-2">* required. A required field with no value blocks sending until it’s filled.</p>
    </div>
  );
}
