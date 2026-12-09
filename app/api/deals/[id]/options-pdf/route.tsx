import { renderToBuffer } from '@react-pdf/renderer';
import { NextResponse } from 'next/server';
import { OptionsPdf } from '@/components/deals/options/OptionsPdf';
import { audit } from '@/lib/audit';
import { optionsModelSchema } from '@/lib/deals/options';
import { canViewDeal, loadDeal } from '@/lib/deals/repo';
import { apiUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fmtDate = (d: Date) => d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });

/** The deal's three options as a PDF: ?audience=customer for prices only, otherwise internal. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await apiUser();
  if (error) return error;
  const { id } = await params;
  const deal = await loadDeal(id);
  if (!deal || !canViewDeal(user, deal)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = optionsModelSchema.safeParse(deal.optionsModel);
  if (!parsed.success) return NextResponse.json({ error: 'This deal has no options yet.' }, { status: 404 });
  const audience = new URL(req.url).searchParams.get('audience') === 'customer' ? 'customer' : 'internal';

  const [assumptions, branding] = await Promise.all([getSetting('assumptions'), getSetting('branding')]);
  const today = new Date();
  const customerName = deal.customer?.companyName ?? deal.reseller?.tradingName ?? deal.reseller?.registeredName ?? 'Customer';
  const pdf = await renderToBuffer(
    <OptionsPdf
      audience={audience}
      model={parsed.data}
      companyName={branding.companyName}
      reference={deal.reference}
      version={deal.version}
      title={deal.title}
      customerName={customerName}
      issuedOn={fmtDate(today)}
      validUntil={fmtDate(new Date(today.getTime() + assumptions.proposalValidityDays * 86_400_000))}
      vatRatePct={assumptions.vatRatePct}
    />,
  );
  const fileName = `G-Matrix-Options-${deal.reference}${audience === 'internal' ? '-internal' : ''}.pdf`;
  await audit({ actorId: user.id, actorLabel: user.email, action: 'deal.options_pdf', entityType: 'Deal', entityId: id, summary: `Downloaded the ${audience} options PDF for ${deal.reference}` });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${fileName}"`, 'Cache-Control': 'private, no-store' },
  });
}
