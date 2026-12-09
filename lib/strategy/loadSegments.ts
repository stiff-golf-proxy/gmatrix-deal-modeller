import 'server-only';
import { prisma } from '@/lib/db';
import type { Segment } from './segments';

/** Every pillar and sub-set, archived included (callers decide what to offer). */
export async function loadSegments(): Promise<Segment[]> {
  return prisma.strategySegment.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, description: true, parentId: true, sortOrder: true, archived: true } });
}
