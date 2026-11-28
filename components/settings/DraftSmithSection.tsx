import { Badge } from '@/components/ui/Badge';
import { Group, Row } from '@/components/ui/Grouped';
import { appUrl } from '@/lib/email';
import { prisma } from '@/lib/db';
import { draftsmithMode } from '@/lib/integrations/draftsmith';
import { requirePermission } from '@/lib/session';
import { TestConnection } from './AgreementsClient';
import { SectionHeader } from './SectionHeader';

export async function DraftSmithSection() {
  await requirePermission('settings.view');
  const mode = draftsmithMode();
  const [syncs, events] = await Promise.all([
    prisma.draftSmithSync.findMany({ orderBy: { updatedAt: 'desc' }, take: 15, include: { deal: { select: { reference: true } } } }),
    prisma.webhookEvent.findMany({ orderBy: { receivedAt: 'desc' }, take: 10 }),
  ]);
  return (
    <div className="space-y-8">
      <SectionHeader title="DraftSmith Connection" summary="The G Matrix white-label tenant on DraftSmith." />
      <Group footer="The API key and webhook secret are environment variables on the server (DRAFTSMITH_API_KEY, DRAFTSMITH_WEBHOOK_SECRET). They are never shown or sent to the browser.">
        <Row label="Mode">{mode === 'mock' ? <Badge tone="caution">Mock — nothing leaves the app</Badge> : <Badge tone="positive">Live</Badge>}</Row>
        <Row label="API key" value={process.env.DRAFTSMITH_API_KEY ? 'Set' : 'Not set'} />
        <Row label="Webhook secret" value={process.env.DRAFTSMITH_WEBHOOK_SECRET ? 'Set' : 'Not set'} />
        <Row label="Webhook URL" value={appUrl('/api/webhooks/draftsmith')} />
        <div className="px-4 py-3">
          <TestConnection />
        </div>
      </Group>
      <Group header="Recent sends">
        {syncs.length === 0 ? <Row label="Nothing sent yet" value="" /> : null}
        {syncs.map((s) => (
          <Row key={s.id} label={`${s.deal.reference} · ${s.idempotencyKey.split(':')[2]}`}>
            <span className="flex items-center justify-end gap-2">
              {s.status === 'sent' ? <Badge tone="positive">Sent</Badge> : s.status === 'failed' ? <Badge tone="negative">Failed</Badge> : <Badge>{s.status}</Badge>}
              <span className="text-footnote">{s.lastWebhookEvent?.replace('contract.', '') ?? ''}</span>
            </span>
          </Row>
        ))}
      </Group>
      <Group header="Recent webhook events">
        {events.length === 0 ? <Row label="None received yet" value="" /> : null}
        {events.map((e) => (
          <Row key={e.id} label={e.event} value={`${e.receivedAt.toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${e.processedAt ? '' : ' · not processed'}`} />
        ))}
      </Group>
    </div>
  );
}
