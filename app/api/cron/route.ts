import { timingSafeEqual } from 'node:crypto';
import { runDailyJobs } from '@/lib/jobs/daily';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Scheduled jobs (brief §13.2), called by the Railway cron function once a day:
 *   POST /api/cron   Authorization: Bearer <CRON_SECRET>
 * Not behind the login (no user), so it is protected by the shared secret instead.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? '';
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const ok = secret.length >= 32 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const force = new URL(req.url).searchParams.get('force') === '1';
  return Response.json({ ok: true, results: await runDailyJobs({ force }) });
}
