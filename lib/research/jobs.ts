import 'server-only';
import { prisma } from '@/lib/db';
import { coverageDue } from './coverage';
import { executeRun, researchMode, startResearchRun } from './runner';

/** At most this many countries per daily run, to keep spend and run time bounded. */
const MAX_PER_DAY = 5;

/**
 * Weekly Sigfox / LoRaWAN recheck for shortlisted and profiled countries (run from the daily job when
 * coverageCheckedAt is older than 7 days). A change records evidence, updates the flag and raises an
 * alert on the Markets page. The stage is never changed.
 */
export async function runCoverageRechecks(today: Date) {
  if (researchMode() === 'claude' && !process.env.ANTHROPIC_API_KEY) return { skipped: 'ANTHROPIC_API_KEY not set' };
  const candidates = await prisma.marketCountry.findMany({
    where: { OR: [{ shortlisted: true }, { stage: { in: ['SHORTLISTED', 'PROFILED'] } }] },
    select: { id: true, countryCode: true, shortlisted: true, stage: true, coverageCheckedAt: true },
    orderBy: { coverageCheckedAt: { sort: 'asc', nulls: 'first' } },
  });
  const due = candidates.filter((c) => coverageDue(c, today)).slice(0, MAX_PER_DAY);
  const results: Record<string, string> = {};
  for (const c of due) {
    try {
      const runId = await startResearchRun('COVERAGE_CHECK', { countryId: c.id }, null);
      await executeRun(runId);
      const run = await prisma.researchRun.findUnique({ where: { id: runId }, select: { status: true, outcome: true, error: true } });
      results[c.countryCode] = run?.status === 'SUCCEEDED' ? (run.outcome ?? 'ok') : `failed: ${run?.error ?? 'unknown'}`;
    } catch (e) {
      results[c.countryCode] = `failed: ${(e as Error).message}`;
    }
  }
  return { due: due.length, waiting: candidates.filter((c) => coverageDue(c, today)).length - due.length, results };
}
