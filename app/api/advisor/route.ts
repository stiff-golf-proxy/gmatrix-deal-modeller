import { z } from 'zod';
import { apiUser } from '@/lib/session';
import { AdvisorUnavailable, runTurn } from '@/lib/advisor/runtime';
import type { AdvisorEvent } from '@/lib/advisor/types';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const bodySchema = z.object({
  conversationId: z.string().nullable().optional(),
  text: z.string().max(8000).optional(),
  documentId: z.string().max(60).optional(),
  confirm: z.object({ actionId: z.string(), decision: z.enum(['confirm', 'cancel']) }).optional(),
  screen: z.object({ path: z.string().max(300), dealId: z.string().max(60).nullable().optional(), scenarioId: z.string().max(60).nullable().optional(), resellerId: z.string().max(60).nullable().optional() }),
});

/** The advisor chat (brief §11.5): server-only, streamed to the panel as server-sent events. */
export async function POST(req: Request) {
  const { user, error } = await apiUser();
  if (error) return error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Bad request.' }, { status: 400 });
  // Per-user brake: 30 messages per 10 minutes.
  const rl = rateLimit(`advisor:${user.id}`, 30, 10 * 60_000);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AdvisorEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          /* client went away */
        }
      };
      try {
        if (!rl.ok) throw new AdvisorUnavailable(`You’re sending messages quickly — try again in ${Math.ceil(rl.retryAfterMs / 60_000)} minute${rl.retryAfterMs > 60_000 ? 's' : ''}.`);
        await runTurn({ user, conversationId: parsed.data.conversationId, text: parsed.data.text, documentId: parsed.data.documentId, confirm: parsed.data.confirm, screen: parsed.data.screen, emit: send, signal: req.signal });
      } catch (e) {
        send({ type: 'error', message: e instanceof AdvisorUnavailable ? e.message : 'Something went wrong in the advisor.' });
        if (!(e instanceof AdvisorUnavailable)) console.error('[advisor] route', e);
        send({ type: 'done' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' } });
}
