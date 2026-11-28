import { advisorMode } from '@/lib/advisor/runtime';
import { monthKeyNow } from '@/lib/advisor/usage';
import { can } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { AdvisorSettingsForm } from './AdvisorSettingsForm';
import { SectionHeader } from './SectionHeader';

export async function AdvisorSection() {
  const me = await requirePermission('settings.view');
  const month = monthKeyNow();
  const [settings, usage, convos, viaAdvisor] = await Promise.all([
    getSetting('advisor'),
    prisma.advisorUsage.findMany({ where: { month }, orderBy: { costZar: 'desc' } }),
    prisma.advisorConversation.count({ where: { updatedAt: { gte: new Date(`${month}-01T00:00:00Z`) } } }),
    prisma.auditLog.count({ where: { viaAdvisor: true, at: { gte: new Date(`${month}-01T00:00:00Z`) } } }),
  ]);
  const users = await prisma.user.findMany({ where: { id: { in: usage.map((u) => u.userId) } }, select: { id: true, name: true } });
  const keySet = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  return (
    <div className="space-y-8">
      <SectionHeader title="AI Advisor" summary="Model, business context and monthly budget. Changes apply to new conversations." />
      <AdvisorSettingsForm
        editable={can(me.role, 'settings.edit')}
        initial={settings}
        status={advisorMode() === 'mock' ? 'Test mode (ADVISOR_MODE=mock): scripted replies, no Claude calls.' : keySet ? 'Connected: the Claude API key is set on the server.' : 'Not connected: set ANTHROPIC_API_KEY on the server (Railway variables) to switch the advisor on.'}
        statusOk={advisorMode() === 'mock' || keySet}
        month={month}
        usage={usage.map((u) => ({ name: users.find((x) => x.id === u.userId)?.name ?? 'Former user', requests: u.requests, input: u.inputTokens, output: u.outputTokens, cacheRead: u.cacheReadTokens, costZar: Number(u.costZar) }))}
        conversations={convos}
        actions={viaAdvisor}
      />
    </div>
  );
}
