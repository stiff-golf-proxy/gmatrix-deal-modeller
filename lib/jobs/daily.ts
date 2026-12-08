import 'server-only';
import { syncTemplatesCore } from '@/lib/agreements/sync';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { appUrl, sendEmail } from '@/lib/email';
import { loadCoverage, OPEN_STAGES } from '@/lib/insights/data';
import { draftsmithMode } from '@/lib/integrations/draftsmith';
import { resellerName } from '@/lib/resellers/access';
import { runCoverageRechecks } from '@/lib/research/jobs';
import { getSetting } from '@/lib/settings';
import { STAGE_LABEL } from '@/lib/stages';
import { dueReminders, weekKey } from './reminders';

const DOC_LABEL: Record<string, string> = { agreement: 'Reseller agreement', renewal: 'Renewal agreement', addendum: 'Addendum', bbbee: 'B-BBEE certificate', registration: 'Company registration', tax_clearance: 'Tax clearance', other: 'Document' };

async function admins() {
  return prisma.user.findMany({ where: { role: 'ADMIN', active: true }, select: { email: true, name: true } });
}

/** Expiry and renewal reminders to each reseller's account manager (or the Admins when there is none). */
async function resellerReminders(today: Date) {
  const rs = await prisma.reseller.findMany({ where: { status: { not: 'TERMINATED' } }, include: { documents: true, accountManager: { select: { email: true, name: true, active: true } } } });
  const sent = new Set((await prisma.reminderSent.findMany({ where: { OR: [{ key: { startsWith: 'doc:' } }, { key: { startsWith: 'agreement:' } }] }, select: { key: true } })).map((s) => s.key));
  const due = dueReminders(
    rs.map((r) => ({
      id: r.id,
      name: resellerName(r),
      status: r.status,
      agreementEnd: r.agreementEnd,
      bbbeeExpiry: r.bbbeeExpiry,
      documents: [
        ...r.documents.map((d) => ({ id: d.id, label: `${DOC_LABEL[d.type] ?? 'Document'} (“${d.fileName}”)`, expiresAt: d.expiresAt })),
        // B-BBEE expiry recorded on the profile without a certificate uploaded.
        ...(r.bbbeeExpiry && !r.documents.some((d) => d.type === 'bbbee') ? [{ id: `bbbee-${r.id}`, label: 'B-BBEE certificate', expiresAt: r.bbbeeExpiry }] : []),
      ],
    })),
    today,
    sent,
  );
  const fallback = await admins();
  const byRecipient = new Map<string, { name: string; items: typeof due }>();
  for (const d of due) {
    const r = rs.find((x) => x.id === d.resellerId)!;
    const to = r.accountManager?.active ? [r.accountManager] : fallback;
    for (const u of to) byRecipient.set(u.email, { name: u.name, items: [...(byRecipient.get(u.email)?.items ?? []), d] });
  }
  let emails = 0;
  for (const [email, { name, items }] of byRecipient) {
    const grouped = [...new Set(items.map((i) => i.resellerId))].map((id) => {
      const its = items.filter((i) => i.resellerId === id);
      return `${its[0]!.resellerName} — ${appUrl(`/resellers/${id}?tab=documents`)}\n${its.map((i) => `  • ${i.line}`).join('\n')}`;
    });
    await sendEmail({ to: email, subject: `Reseller reminders: ${items.length} item${items.length === 1 ? '' : 's'} need attention`, text: `Hi ${name.split(' ')[0]},\n\nThese reseller documents and agreements need attention:\n\n${grouped.join('\n\n')}\n\n— G Matrix Deal Modeller` });
    emails++;
  }
  for (const d of due) await prisma.reminderSent.upsert({ where: { key: d.key }, create: { key: d.key, to: [...byRecipient.keys()].join(',').slice(0, 500) }, update: {} });
  return { reminders: due.length, emails };
}

/** Monday digest to each deal owner: stalled deals, overdue next actions, close dates in the past. */
async function pipelineDigest(today: Date, force: boolean) {
  if (!force && today.getUTCDay() !== 1) return { skipped: 'not Monday' };
  const stalledDays = (await getSetting('assumptions')).stalledDealDays;
  const deals = await prisma.deal.findMany({ where: { isCurrentVersion: true, stage: { in: OPEN_STAGES } }, include: { owner: { select: { id: true, email: true, name: true, active: true } }, customer: { select: { companyName: true } }, reseller: { select: { registeredName: true, tradingName: true } } } });
  const start = new Date(today.toISOString().slice(0, 10));
  const flagged = deals
    .map((d) => {
      const why: string[] = [];
      const inStage = Math.floor((today.getTime() - d.stageChangedAt.getTime()) / 86_400_000);
      if (inStage > stalledDays) why.push(`${inStage} days in ${STAGE_LABEL[d.stage]}`);
      if (d.nextActionDue && d.nextActionDue < start) why.push(`next action overdue: ${d.nextAction ?? 'no action set'}`);
      if (d.expectedCloseDate && d.expectedCloseDate < start) why.push(`close date ${d.expectedCloseDate.toISOString().slice(0, 10)} has passed`);
      return { d, why };
    })
    .filter((x) => x.why.length && x.d.owner.active);
  const week = weekKey(today);
  let emails = 0;
  for (const owner of [...new Map(flagged.map((f) => [f.d.owner.id, f.d.owner])).values()]) {
    const key = `digest:${owner.id}:${week}`;
    if (await prisma.reminderSent.findUnique({ where: { key } })) continue;
    const mine = flagged.filter((f) => f.d.owner.id === owner.id);
    const lines = mine.map(({ d, why }) => `• ${d.reference} ${d.customer?.companyName ?? (d.reseller ? resellerName(d.reseller) : d.title)} — ${why.join('; ')}\n  ${appUrl(`/deals/${d.id}`)}`);
    await sendEmail({ to: owner.email, subject: `Pipeline check: ${mine.length} deal${mine.length === 1 ? '' : 's'} need an update`, text: `Hi ${owner.name.split(' ')[0]},\n\nThese open deals need attention this week:\n\n${lines.join('\n')}\n\nUpdate the stage, close date or next action so the forecast stays right.\n${appUrl('/pipeline')}\n\n— G Matrix Deal Modeller` });
    await prisma.reminderSent.create({ data: { key, to: owner.email } });
    emails++;
  }
  return { flagged: flagged.length, emails };
}

/** Keep one Overhead Coverage snapshot per month (the latest value in the month wins). */
async function coverageSnapshot(today: Date) {
  const cov = await loadCoverage(today);
  const cur = cov.result.current;
  const month = new Date(`${today.toISOString().slice(0, 7)}-01T00:00:00Z`);
  await prisma.coverageSnapshot.upsert({ where: { month }, create: { month, overheads: cur.overheads, contractedAnnuity: cur.contracted, ratio: cur.ratio ?? 0 }, update: { overheads: cur.overheads, contractedAnnuity: cur.contracted, ratio: cur.ratio ?? 0 } });
  return { month: month.toISOString().slice(0, 7), ratio: cur.ratio };
}

/** Run every daily job; one failing job never stops the others. */
export async function runDailyJobs(opts: { force?: boolean } = {}) {
  const today = new Date();
  const results: Record<string, unknown> = {};
  const run = async (name: string, fn: () => Promise<unknown>) => {
    try {
      results[name] = await fn();
    } catch (e) {
      console.error(`[jobs] ${name} failed`, e);
      results[name] = { error: (e as Error).message };
    }
  };
  await run('resellerReminders', () => resellerReminders(today));
  await run('pipelineDigest', () => pipelineDigest(today, !!opts.force));
  await run('coverageSnapshot', () => coverageSnapshot(today));
  // Weekly per country (coverageCheckedAt older than 7 days); runs daily to pick up whatever is due.
  await run('marketCoverage', () => runCoverageRechecks(today));
  await run('templateSync', async () => (draftsmithMode() === 'live' ? syncTemplatesCore() : { skipped: 'DraftSmith in mock mode' }));
  await audit({ actorLabel: 'scheduled job', action: 'jobs.daily', summary: `Daily jobs ran: ${Object.entries(results).map(([k, v]) => `${k} ${v && typeof v === 'object' && 'error' in v ? 'failed' : 'ok'}`).join(', ')}`, after: results });
  console.info('[jobs] daily', JSON.stringify(results));
  return results;
}
