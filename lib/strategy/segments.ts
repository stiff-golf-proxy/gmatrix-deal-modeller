/**
 * Strategy segments and deal allocations (Dec 2026). The business is split into REGIONAL (local)
 * and INTERNATIONAL. Regional runs on pillars (Infrastructure Security — Government, Telcos, …), each
 * with optional sub-sets; people add pillars and sub-sets as the business grows. International is
 * allocated by country. A deal carries one allocation: its scope and percentages that add to at most
 * 100 (the rest shows as "Not allocated"). Pure and client-safe.
 */
import { z } from 'zod';

export const SCOPES = ['REGIONAL', 'INTERNATIONAL'] as const;
export type Scope = (typeof SCOPES)[number];
export const SCOPE_LABEL: Record<Scope, string> = { REGIONAL: 'Regional', INTERNATIONAL: 'International' };

/** The pillars a fresh install starts with (owner, 9 Dec 2026). */
export const DEFAULT_PILLARS = ['Infrastructure Security — Government', 'Infrastructure Security — Private', 'Consumer Security', 'Telcos', 'Temperature & Cooling', 'Tracking'] as const;

export interface Segment {
  id: string;
  name: string;
  description: string | null;
  parentId: string | null;
  sortOrder: number;
  archived: boolean;
}

export interface Pillar extends Segment {
  subsets: Segment[];
}

/** Pillars in order, each with its sub-sets in order. Archived ones are kept only when asked. */
export function segmentTree(all: Segment[], includeArchived = false): Pillar[] {
  const live = includeArchived ? all : all.filter((s) => !s.archived);
  const byOrder = (a: Segment, b: Segment) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  return live
    .filter((s) => !s.parentId)
    .sort(byOrder)
    .map((p) => ({ ...p, subsets: live.filter((s) => s.parentId === p.id).sort(byOrder) }));
}

export const allocationSchema = z
  .object({
    scope: z.enum(SCOPES),
    /** REGIONAL: a pillar or sub-set id. INTERNATIONAL: an ISO 3166-1 alpha-2 country code. */
    lines: z.array(z.object({ key: z.string().min(1).max(40), pct: z.number().min(0).max(100) })).max(40),
  })
  .refine((a) => a.lines.reduce((s, l) => s + l.pct, 0) <= 100.0001, { message: 'The allocation adds up to more than 100%.' })
  .refine((a) => new Set(a.lines.map((l) => l.key)).size === a.lines.length, { message: 'Each pillar or country appears once.' });
export type Allocation = z.infer<typeof allocationSchema>;

export function parseAllocation(json: unknown): Allocation | null {
  const r = allocationSchema.safeParse(json);
  return r.success ? { ...r.data, lines: r.data.lines.filter((l) => l.pct > 0) } : null;
}

export const allocatedPct = (a: Allocation | null) => (a ? a.lines.reduce((s, l) => s + l.pct, 0) : 0);

/** "Telcos 60% · Tracking 40%", for lists and the deal header. */
export function describeAllocation(a: Allocation | null, nameOf: (key: string) => string): string {
  if (!a || !a.lines.length) return 'Not allocated';
  const parts = [...a.lines].sort((x, y) => y.pct - x.pct).map((l) => `${nameOf(l.key)} ${Math.round(l.pct)}%`);
  const rest = 100 - allocatedPct(a);
  return `${SCOPE_LABEL[a.scope]}: ${parts.join(' · ')}${rest >= 0.5 ? ` · ${Math.round(rest)}% not allocated` : ''}`;
}
