import { uploadDocument } from '@/app/actions/quotes';
import { auth } from '@/auth';

/** Document upload for scripted clients (the advisor test cases); the panel calls the same action directly. */
export async function POST(req: Request) {
  if (!(await auth())?.user?.id) return Response.json({ ok: false, error: 'Sign in first.' }, { status: 401 });
  return Response.json(await uploadDocument(await req.formData()));
}
