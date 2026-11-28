import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyWebhookSignature } from '@/lib/integrations/draftsmith/webhook';
import type { WebhookPayload } from '@/lib/integrations/draftsmith';

export const runtime = 'nodejs';

/**
 * Inbound DraftSmith events. Public (no session) but signature-verified. Events are stored and
 * de-duplicated by id now; applying them to deals (status, Signed → coverage) lands in step 9.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get('x-draftsmith-signature'), process.env.DRAFTSMITH_WEBHOOK_SECRET ?? '')) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }
  let payload: WebhookPayload;
  try {
    payload = JSON.parse(raw) as WebhookPayload;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!payload.id || !payload.event) return NextResponse.json({ error: 'Missing id or event' }, { status: 400 });
  await prisma.webhookEvent.upsert({ where: { id: payload.id }, create: { id: payload.id, event: payload.event, payload: JSON.parse(raw) }, update: {} });
  return NextResponse.json({ received: true });
}
