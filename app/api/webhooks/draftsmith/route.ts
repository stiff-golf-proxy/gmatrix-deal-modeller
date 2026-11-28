import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { applyContractEvent } from '@/lib/integrations/draftsmith/events';
import { verifyWebhookSignature } from '@/lib/integrations/draftsmith/webhook';
import type { WebhookPayload } from '@/lib/integrations/draftsmith';

export const runtime = 'nodejs';

/** Inbound DraftSmith events. Public (no session) but signature-verified and de-duplicated by event id. */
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
  if (!payload.id || !payload.event || !payload.contractId) return NextResponse.json({ error: 'Missing id, event or contractId' }, { status: 400 });
  const existing = await prisma.webhookEvent.findUnique({ where: { id: payload.id } });
  if (existing?.processedAt) return NextResponse.json({ received: true, duplicate: true });
  await prisma.webhookEvent.upsert({ where: { id: payload.id }, create: { id: payload.id, event: payload.event, payload: JSON.parse(raw) }, update: {} });
  const r = await applyContractEvent(payload);
  await prisma.webhookEvent.update({ where: { id: payload.id }, data: { processedAt: new Date() } });
  return NextResponse.json({ received: true, ...r });
}
