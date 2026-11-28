import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { resellerScope } from '@/lib/resellers/access';
import { signedDownloadUrl } from '@/lib/storage';

/** Download a reseller document: permission check first, then a five-minute signed URL (brief §13.1). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.role) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const { id, docId } = await params;
  const reseller = await prisma.reseller.findFirst({ where: { id, ...resellerScope({ id: user.id, role: user.role }) } });
  if (!reseller) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const doc = await prisma.resellerDocument.findFirst({ where: { id: docId, resellerId: id } });
  if (!doc || doc.fileKey.startsWith('unstored/') || doc.fileKey.startsWith('draftsmith:')) return NextResponse.json({ error: 'There is no stored file for this document.' }, { status: 404 });
  return NextResponse.redirect(await signedDownloadUrl(doc.fileKey, doc.fileName));
}
