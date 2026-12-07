import { prisma } from '@/lib/db';
import type { Entity, EntityKind, Holding, StructureStatus } from './ownership';

export async function loadStructure(): Promise<{ entities: Entity[]; holdings: Holding[] }> {
  const [rows, links] = await Promise.all([prisma.structureEntity.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }), prisma.shareholding.findMany()]);
  return {
    entities: rows.map((e) => ({ id: e.id, name: e.name, kind: e.kind as EntityKind, jurisdiction: e.jurisdiction, status: e.status as StructureStatus, role: e.role, notes: e.notes })),
    holdings: links.map((h) => ({ id: h.id, holderId: h.holderId, heldId: h.heldId, pct: Number(h.pct), status: h.status as StructureStatus, note: h.note })),
  };
}
