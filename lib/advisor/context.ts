import 'server-only';
import { prisma } from '@/lib/db';
import { canViewDeal, scenarioToDraft } from '@/lib/deals/repo';
import { resellerName, resellerScope } from '@/lib/resellers/access';
import type { CurrentUser } from '@/lib/session';
import { STAGE_LABEL } from '@/lib/stages';
import type { ScreenContext } from './types';

const PAGES: [RegExp, string][] = [
  [/^\/present\//, 'Customer presentation (Customer mode)'],
  [/^\/deals\/[^/]+\/compare/, 'Scenario comparison'],
  [/^\/deals\/[^/]+\/proposal/, 'Proposal editor'],
  [/^\/deals\/[^/]+\/agreement/, 'Convert to Agreement'],
  [/^\/deals\/import/, 'Add from a document'],
  [/^\/deals\/[^/]+/, 'Deal Builder'],
  [/^\/deals/, 'Deal library'],
  [/^\/pipeline/, 'Pipeline'],
  [/^\/resellers\/[^/]+/, 'Reseller profile'],
  [/^\/resellers/, 'Resellers'],
  [/^\/customers/, 'Customers'],
  [/^\/products/, 'Products'],
  [/^\/approvals/, 'Approvals'],
  [/^\/settings/, 'Settings'],
  [/^\/$/, 'Overview — Overhead Coverage'],
];

export const isCustomerMode = (s: ScreenContext) => s.path.startsWith('/present/');

/** A short, permission-checked description of where the user is, prepended to each message. */
export async function describeScreen(user: CurrentUser, s: ScreenContext): Promise<{ text: string; dealId: string | null }> {
  const page = PAGES.find(([re]) => re.test(s.path.split('?')[0]!))?.[1] ?? s.path;
  const lines = [`Today: ${new Date().toISOString().slice(0, 10)}.`, `Screen: ${page} (${s.path}).`];
  let dealId: string | null = null;
  if (s.dealId) {
    const d = await prisma.deal.findUnique({ where: { id: s.dealId }, include: { customer: { select: { companyName: true } }, reseller: { select: { registeredName: true, tradingName: true } }, scenarios: { include: { lines: true, additionalCosts: true }, orderBy: { sortOrder: 'asc' } } } });
    if (d && canViewDeal(user, d)) {
      dealId = d.id;
      const sc = d.scenarios.map((x) => {
        const dr = scenarioToDraft(x);
        return `${x.selected ? '★ ' : ''}“${x.name}” (id ${x.id}; ${dr.type.toLowerCase()}, ${dr.termMonths} months, ${dr.lines.reduce((a, l) => a + l.quantity, 0)} units)`;
      });
      lines.push(`Open deal: ${d.reference} “${d.title}” (id ${d.id}) — ${d.channel === 'RESELLER' && d.reseller ? `through reseller ${resellerName(d.reseller)}` : `for ${d.customer?.companyName ?? 'no customer'}`}, stage ${STAGE_LABEL[d.stage]}, version ${d.version}${d.isCurrentVersion ? '' : ' (archived, read-only)'}. Scenarios: ${sc.join('; ') || 'none (estimates only)'}.${s.scenarioId ? ` The user is looking at scenario id ${s.scenarioId}.` : ''}`);
    }
  }
  if (s.resellerId) {
    const r = await prisma.reseller.findFirst({ where: { id: s.resellerId, ...resellerScope(user) } });
    if (r) lines.push(`Open reseller: ${resellerName(r)} (id ${r.id}), ${r.status.toLowerCase()}.`);
  }
  lines.push(isCustomerMode(s) ? 'Customer mode: ON — the customer may see the screen. Do not reveal internal figures.' : 'Customer mode: off.');
  return { text: `<context>\n${lines.join('\n')}\n</context>`, dealId };
}
