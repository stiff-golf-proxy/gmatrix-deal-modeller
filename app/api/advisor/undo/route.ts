import { undoAdvisor } from '@/app/actions/advisor';
import { apiUser } from '@/lib/session';

/** Undo for scripted clients (the advisor test cases); the panel calls the same action directly. */
export async function POST(req: Request) {
  const { error } = await apiUser();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as { actionId?: string; conversationId?: string; turnId?: string };
  return Response.json(await undoAdvisor({ actionId: body.actionId, conversationId: body.conversationId, turnId: body.turnId }));
}
