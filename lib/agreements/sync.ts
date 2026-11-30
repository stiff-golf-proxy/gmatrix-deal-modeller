import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { draftsmith, withRetry } from '@/lib/integrations/draftsmith';
import { DEFAULT_FIELD_MAP } from './fields';

/** Pull templates and field schemas from DraftSmith (Settings button and the nightly job share this). */
export async function syncTemplatesCore(): Promise<{ total: number; added: number; updated: number }> {
  const { value: templates } = await withRetry(() => draftsmith().listTemplates());
  let added = 0;
  let updated = 0;
  for (const t of templates) {
    const existing = await prisma.agreementTemplate.findUnique({ where: { draftsmithTemplateId: t.id } });
    if (existing) {
      await prisma.agreementTemplate.update({ where: { id: existing.id }, data: { name: t.name, type: t.type, status: t.status, fieldSchema: t.fields as unknown as Prisma.InputJsonValue, lastSyncedAt: new Date() } });
      updated++;
    } else {
      const fieldMap = Object.fromEntries(t.fields.filter((f) => DEFAULT_FIELD_MAP[f.key]).map((f) => [f.key, DEFAULT_FIELD_MAP[f.key]!]));
      await prisma.agreementTemplate.create({ data: { draftsmithTemplateId: t.id, name: t.name, type: t.type, status: t.status, fieldSchema: t.fields as unknown as Prisma.InputJsonValue, fieldMap, lastSyncedAt: new Date() } });
      added++;
    }
  }
  return { total: templates.length, added, updated };
}
