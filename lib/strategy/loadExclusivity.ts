import { prisma } from '@/lib/db';
import { parseProgramme } from '@/lib/programme/analysis';
import { deploymentCurve } from '@/lib/programme/engine';
import type { Exclusivity, ExclusivityStatus, Minimum, Trigger } from './exclusivity';

export interface DealOption {
  id: string;
  reference: string;
  title: string;
  /** Monthly rollout from the deal's programme model; null when it isn't modelled as a programme. */
  curve: number[] | null;
  unitLabel: string | null;
}

/** Exclusivities plus the deals they can link to. Links follow a deal to its current version. */
export async function loadExclusivities(): Promise<{ exclusivities: Exclusivity[]; deals: DealOption[] }> {
  const [rows, dealRows] = await Promise.all([
    prisma.exclusivity.findMany({ orderBy: [{ createdAt: 'asc' }], include: { deal: { select: { id: true, rootDealId: true } } } }),
    prisma.deal.findMany({ where: { isCurrentVersion: true }, orderBy: { reference: 'asc' }, select: { id: true, rootDealId: true, reference: true, title: true, programme: true } }),
  ]);
  const currentByRoot = new Map(dealRows.map((d) => [d.rootDealId ?? d.id, d.id]));
  const deals: DealOption[] = dealRows.map((d) => {
    let curve: number[] | null = null;
    let unitLabel: string | null = null;
    if (d.programme) {
      try {
        const p = parseProgramme(d.programme);
        curve = deploymentCurve(p);
        unitLabel = p.rollout.unitLabel ?? null;
      } catch {
        curve = null;
      }
    }
    return { id: d.id, reference: d.reference, title: d.title, curve, unitLabel };
  });
  const exclusivities: Exclusivity[] = rows.map((r) => ({
    id: r.id,
    holder: r.holder,
    entityId: r.entityId,
    dealId: r.deal ? (currentByRoot.get(r.deal.rootDealId ?? r.deal.id) ?? r.deal.id) : null,
    product: r.product,
    sector: r.sector,
    territory: r.territory,
    status: r.status as ExclusivityStatus,
    startDate: r.startDate ? r.startDate.toISOString().slice(0, 10) : null,
    termMonths: r.termMonths,
    fromMonth: r.fromMonth,
    unitLabel: r.unitLabel,
    minimums: (Array.isArray(r.minimums) ? r.minimums : []) as unknown as Minimum[],
    triggers: (Array.isArray(r.triggers) ? r.triggers : []) as unknown as Trigger[],
    carveOuts: r.carveOuts,
    notes: r.notes,
  }));
  return { exclusivities, deals };
}
