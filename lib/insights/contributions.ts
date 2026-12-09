/**
 * Where the pipeline comes from: each open deal's value split by sales channel (direct or the
 * reseller), by strategy pillar (from its allocation) or by product (from its quote lines). Pure; the
 * Pipeline page feeds it rows and draws the result.
 */
import { parseAllocation, type Allocation, type Pillar } from '@/lib/strategy/segments';

export type ContributionDimension = 'channel' | 'pillar' | 'product';

export interface ContributionDeal {
  id: string;
  reference: string;
  title: string;
  /** Total value over the term, and the same weighted by probability. */
  tcv: number;
  weighted: number;
  channelKey: string;
  channelLabel: string;
  allocation: Allocation | null;
  /** Shares of the deal's value by product, adding to 1; empty when the deal has no quote lines. */
  products: { key: string; label: string; share: number }[];
}

export interface ContributionPart {
  key: string;
  label: string;
  value: number;
  share: number;
  deals: number;
  /** A pillar's sub-sets, or International's countries. */
  children: { key: string; label: string; value: number }[];
}

export const NOT_ALLOCATED = '__none';
export const NOT_ITEMISED = '__unitemised';
export const OTHER = '__other';
export const INTERNATIONAL = '__intl';

/** At most this many named parts; the rest fold into "Other" (colours are never cycled). */
export const MAX_PARTS = 7;

type Slice = { key: string; label: string; child?: { key: string; label: string }; fraction: number };

function slices(d: ContributionDeal, dim: ContributionDimension, pillars: Pillar[], countryName: (code: string) => string): Slice[] {
  if (dim === 'channel') return [{ key: d.channelKey, label: d.channelLabel, fraction: 1 }];
  if (dim === 'product') return d.products.length ? d.products.map((p) => ({ key: p.key, label: p.label, fraction: p.share })) : [{ key: NOT_ITEMISED, label: 'Not itemised', fraction: 1 }];
  const out: Slice[] = [];
  const a = d.allocation;
  let used = 0;
  for (const l of a?.lines ?? []) {
    const f = l.pct / 100;
    used += f;
    if (a!.scope === 'INTERNATIONAL') {
      out.push({ key: INTERNATIONAL, label: 'International', child: { key: l.key, label: countryName(l.key) }, fraction: f });
      continue;
    }
    const pillar = pillars.find((p) => p.id === l.key || p.subsets.some((s) => s.id === l.key));
    if (!pillar) {
      out.push({ key: NOT_ALLOCATED, label: 'Not allocated', fraction: f });
      continue;
    }
    const sub = pillar.subsets.find((s) => s.id === l.key);
    out.push({ key: pillar.id, label: pillar.name, child: sub ? { key: sub.id, label: sub.name } : undefined, fraction: f });
  }
  if (used < 0.99995) out.push({ key: NOT_ALLOCATED, label: 'Not allocated', fraction: 1 - used });
  return out;
}

/**
 * The pipeline split along one dimension, largest first. Pillars keep their own order; "Not
 * allocated", "Not itemised" and "Other" always come last.
 */
export function contributions(deals: ContributionDeal[], dim: ContributionDimension, opts: { weighted: boolean; pillars?: Pillar[]; countryName?: (code: string) => string }): { parts: ContributionPart[]; total: number } {
  const pillars = opts.pillars ?? [];
  const map = new Map<string, ContributionPart & { dealIds: Set<string>; childMap: Map<string, { key: string; label: string; value: number }> }>();
  for (const d of deals) {
    const v = opts.weighted ? d.weighted : d.tcv;
    for (const s of slices(d, dim, pillars, opts.countryName ?? ((c) => c))) {
      const part = map.get(s.key) ?? { key: s.key, label: s.label, value: 0, share: 0, deals: 0, children: [], dealIds: new Set<string>(), childMap: new Map() };
      part.value += v * s.fraction;
      part.dealIds.add(d.id);
      if (s.child) {
        const c = part.childMap.get(s.child.key) ?? { ...s.child, value: 0 };
        c.value += v * s.fraction;
        part.childMap.set(s.child.key, c);
      }
      map.set(s.key, part);
    }
  }
  const total = [...map.values()].reduce((t, p) => t + p.value, 0);
  const tail = new Set([NOT_ALLOCATED, NOT_ITEMISED]);
  const pillarOrder = (k: string) => {
    const i = pillars.findIndex((p) => p.id === k);
    return i < 0 ? (k === INTERNATIONAL ? pillars.length : Infinity) : i;
  };
  let parts = [...map.values()]
    .filter((p) => p.value !== 0)
    .map(({ dealIds, childMap, ...p }) => ({ ...p, deals: dealIds.size, share: total ? p.value / total : 0, children: [...childMap.values()].sort((a, b) => b.value - a.value) }));
  const named = parts.filter((p) => !tail.has(p.key)).sort((a, b) => (dim === 'pillar' ? pillarOrder(a.key) - pillarOrder(b.key) : b.value - a.value));
  const rest = parts.filter((p) => tail.has(p.key));
  if (named.length > MAX_PARTS) {
    const keep = dim === 'pillar' ? named.slice(0, MAX_PARTS - 1) : [...named].sort((a, b) => b.value - a.value).slice(0, MAX_PARTS - 1);
    const folded = named.filter((p) => !keep.includes(p));
    const other: ContributionPart = {
      key: OTHER,
      label: `Other (${folded.length})`,
      value: folded.reduce((t, p) => t + p.value, 0),
      share: folded.reduce((t, p) => t + p.share, 0),
      deals: new Set(deals.filter((d) => folded.some((f) => slices(d, dim, pillars, opts.countryName ?? ((c) => c)).some((s) => s.key === f.key))).map((d) => d.id)).size,
      children: folded.map((f) => ({ key: f.key, label: f.label, value: f.value })),
    };
    parts = [...keep, other, ...rest];
  } else parts = [...named, ...rest];
  return { parts, total };
}

/** Product shares from quote lines: each line's revenue over the term, or its quantity if unpriced. */
export function productShares(lines: { productId: string | null; productName: string | null; description: string; quantity: number; unitSalePrice: number | null; monthlyFee: number | null }[], termMonths: number): ContributionDeal['products'] {
  const rows = lines.map((l) => ({ key: l.productId ?? `line:${l.description.trim().toLowerCase().slice(0, 60)}`, label: l.productName ?? l.description.trim().slice(0, 60), revenue: l.quantity * ((l.unitSalePrice ?? 0) + (l.monthlyFee ?? 0) * termMonths), qty: l.quantity }));
  const byRevenue = rows.reduce((t, r) => t + r.revenue, 0);
  const byQty = rows.reduce((t, r) => t + r.qty, 0);
  const merged = new Map<string, { key: string; label: string; share: number }>();
  for (const r of rows) {
    const share = byRevenue > 0 ? r.revenue / byRevenue : byQty > 0 ? r.qty / byQty : 0;
    const m = merged.get(r.key) ?? { key: r.key, label: r.label, share: 0 };
    m.share += share;
    merged.set(r.key, m);
  }
  return [...merged.values()].filter((p) => p.share > 0);
}

/** Product shares from an opportunity model's revenue streams, by stream name (without the "(2 per garage)" note). */
export function streamShares(streams: { label: string; revenue: number }[]): ContributionDeal['products'] {
  const total = streams.reduce((t, s) => t + s.revenue, 0);
  if (total <= 0) return [];
  const merged = new Map<string, { key: string; label: string; share: number }>();
  for (const s of streams) {
    const label = s.label.replace(/\s*\([^)]*\)\s*$/, '').trim().slice(0, 60);
    const key = `line:${label.toLowerCase()}`;
    const m = merged.get(key) ?? { key, label, share: 0 };
    m.share += s.revenue / total;
    merged.set(key, m);
  }
  return [...merged.values()];
}

export { parseAllocation };
