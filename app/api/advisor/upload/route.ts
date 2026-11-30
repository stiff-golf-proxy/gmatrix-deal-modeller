import { uploadDocument } from '@/app/actions/quotes';
import { apiUser } from '@/lib/session';

/** Document upload for scripted clients (the advisor test cases); the panel calls the same action directly. */
export async function POST(req: Request) {
  const { error } = await apiUser();
  if (error) return error;
  return Response.json(await uploadDocument(await req.formData()));
}
