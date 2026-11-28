import { undoAdvisor } from '@/app/actions/advisor';
import { auth } from '@/auth';

/** Undo for scripted clients (the advisor test cases); the panel calls the same action directly. */
export async function POST(req: Request) {
  if (!(await auth())?.user?.id) return Response.json({ ok: false, error: 'Sign in first.' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { actionId?: string; conversationId?: string; turnId?: string };
  return Response.json(await undoAdvisor({ actionId: body.actionId, conversationId: body.conversationId, turnId: body.turnId }));
}
