import { renderToBuffer } from '@react-pdf/renderer';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { ProposalPdf } from '@/components/proposal/ProposalPdf';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { loadProposal } from '@/lib/proposal/load';
import { putObject } from '@/lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The branded proposal PDF. Permission-checked; a copy is kept on the deal when storage is configured. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const u = session.user;
  const user = { id: u.id, email: u.email ?? '', name: u.name ?? '', role: u.role, totpEnabled: u.totpEnabled };
  const { id } = await params;
  const p = await loadProposal(id, user);
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const pdf = await renderToBuffer(<ProposalPdf model={p.model} />);
  const fileName = `G-Matrix-Proposal-${p.deal.reference}.pdf`;

  if (process.env.BUCKET_NAME) {
    try {
      const key = `deals/${id}/proposals/${Date.now()}-${fileName}`;
      await putObject(key, pdf, 'application/pdf');
      await prisma.opportunityDocument.create({ data: { dealId: id, type: 'generated_proposal', fileKey: key, fileName, mimeType: 'application/pdf', uploadedById: user.id } });
    } catch (e) {
      console.error('[proposal] could not store a copy:', (e as Error).message);
    }
  }
  await audit({ actorId: user.id, actorLabel: user.email, action: 'proposal.generated', entityType: 'Deal', entityId: id, summary: `Generated proposal PDF for ${p.deal.reference} (version ${p.deal.version})` });

  return new NextResponse(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${fileName}"`, 'Cache-Control': 'private, no-store' },
  });
}
