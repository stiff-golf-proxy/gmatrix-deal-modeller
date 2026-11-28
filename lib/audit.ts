import { viaAdvisor } from './advisor/als';
import { prisma } from './db';

export interface AuditEntry {
  actorId?: string | null;
  actorLabel: string;
  action: string;
  summary: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  viaAdvisor?: boolean;
  ip?: string | null;
}

/** Append-only audit trail. Never throws into the caller: a failed audit write is logged loudly. */
export async function audit(e: AuditEntry): Promise<void> {
  const advisor = e.viaAdvisor ?? viaAdvisor();
  try {
    await prisma.auditLog.create({
      data: {
        actorId: e.actorId ?? null,
        actorLabel: advisor && !e.actorLabel.endsWith('(via Advisor)') ? `${e.actorLabel} (via Advisor)` : e.actorLabel,
        action: e.action,
        summary: e.summary,
        entityType: e.entityType,
        entityId: e.entityId,
        before: e.before === undefined ? undefined : (JSON.parse(JSON.stringify(e.before)) as object),
        after: e.after === undefined ? undefined : (JSON.parse(JSON.stringify(e.after)) as object),
        viaAdvisor: advisor,
        ip: e.ip ?? null,
      },
    });
  } catch (err) {
    console.error('[audit] write failed', e.action, (err as Error).message);
  }
}
