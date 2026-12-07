'use client';

import { useEffect, useRef } from 'react';
import { ENTITY_KINDS, layers, STATUSES, type Entity, type EntityKind, type Holding } from '@/lib/strategy/ownership';

const W = 196;
const H = 66;
const GAP_X = 28;
const GAP_Y = 84;
const PAD = 16;

export const KIND_COLOUR: Record<EntityKind, string> = {
  COMPANY: 'var(--accent)',
  JV: 'var(--positive)',
  TRUST: 'var(--caution)',
  PARTNER: 'var(--series-other)',
  PERSON: 'var(--series-4)',
};

const fmtPct = (n: number) => `${Number(n.toFixed(2))}%`;

/** Owners above what they own; dashed means proposed. Click a box to edit it. */
export function OwnershipChart({ entities, holdings, onSelect, selected }: { entities: Entity[]; holdings: Holding[]; onSelect?: (id: string) => void; selected?: string | null }) {
  const rows = layers(entities, holdings);
  const scroller = useRef<HTMLDivElement>(null);
  const widest = Math.max(1, ...rows.map((r) => r.length));
  const width = PAD * 2 + widest * W + (widest - 1) * GAP_X;
  const height = PAD * 2 + rows.length * H + (rows.length - 1) * GAP_Y;
  const pos = new Map<string, { x: number; y: number }>();
  rows.forEach((row, r) => {
    const rowWidth = row.length * W + (row.length - 1) * GAP_X;
    const x0 = (width - rowWidth) / 2;
    row.forEach((id, i) => pos.set(id, { x: x0 + i * (W + GAP_X), y: PAD + r * (H + GAP_Y) }));
  });

  // Spread lines leaving or entering the same box so they don't sit on top of each other.
  const spread = (list: Holding[], key: 'holderId' | 'heldId', other: 'holderId' | 'heldId') => {
    const out = new Map<Holding, number>();
    const groups = new Map<string, Holding[]>();
    for (const h of list) groups.set(h[key], [...(groups.get(h[key]) ?? []), h]);
    for (const g of groups.values()) {
      g.sort((a, b) => (pos.get(a[other])?.x ?? 0) - (pos.get(b[other])?.x ?? 0));
      g.forEach((h, i) => out.set(h, g.length === 1 ? 0 : (i / (g.length - 1) - 0.5) * Math.min(W - 40, 36 * (g.length - 1))));
    }
    return out;
  };
  const visible = holdings.filter((h) => pos.has(h.holderId) && pos.has(h.heldId));
  const outOff = spread(visible, 'holderId', 'heldId');
  const inOff = spread(visible, 'heldId', 'holderId');

  // On a narrow screen, open centred on the middle of the chart rather than its left edge.
  useEffect(() => {
    const el = scroller.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [width]);

  return (
    <div ref={scroller} className="overflow-x-auto rounded-[var(--radius-card)] bg-surface p-2 shadow-card">
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="mx-auto block max-w-none" role="img" aria-label="Group ownership chart">
        <defs>
          <marker id="own-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L8,4 L0,8 z" fill="var(--label-3)" />
          </marker>
        </defs>
        {visible.map((h) => {
          const a = pos.get(h.holderId)!;
          const b = pos.get(h.heldId)!;
          const x1 = a.x + W / 2 + (outOff.get(h) ?? 0);
          const y1 = a.y + H;
          const x2 = b.x + W / 2 + (inOff.get(h) ?? 0);
          const y2 = b.y - 2;
          const my = (y1 + y2) / 2;
          // Label three-quarters of the way down so labels into the same box separate sideways.
          const t = 0.72;
          const lx = (1 - t) ** 3 * x1 + 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3 * x2;
          const ly = (1 - t) ** 3 * y1 + 3 * (1 - t) ** 2 * t * my + 3 * (1 - t) * t ** 2 * my + t ** 3 * y2;
          const proposed = h.status === 'PROPOSED';
          return (
            <g key={`${h.holderId}-${h.heldId}`}>
              <path d={`M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`} fill="none" stroke="var(--label-3)" strokeWidth={1.5} strokeDasharray={proposed ? '5 4' : undefined} markerEnd="url(#own-arrow)" />
              <rect x={lx - 22} y={ly - 10} width={44} height={20} rx={10} fill="var(--surface)" stroke="var(--separator-strong)" />
              <text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--label)" className="num">
                {fmtPct(h.pct)}
              </text>
            </g>
          );
        })}
        {entities.map((e) => {
          const p = pos.get(e.id);
          if (!p) return null;
          const colour = KIND_COLOUR[e.kind];
          const proposed = e.status === 'PROPOSED';
          const isSel = selected === e.id;
          return (
            <g
              key={e.id}
              transform={`translate(${p.x},${p.y})`}
              onClick={onSelect ? () => onSelect(e.id) : undefined}
              onKeyDown={onSelect ? (ev) => (ev.key === 'Enter' || ev.key === ' ') && onSelect(e.id) : undefined}
              role={onSelect ? 'button' : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={onSelect ? `${e.name}, ${ENTITY_KINDS[e.kind]}, ${e.jurisdiction}${proposed ? ', proposed' : ''}. Edit` : undefined}
              className={onSelect ? 'cursor-pointer focus:outline-none' : undefined}
            >
              <rect width={W} height={H} rx={12} fill="var(--surface)" stroke={isSel ? 'var(--focus)' : colour} strokeWidth={isSel ? 3 : 1.5} strokeDasharray={proposed ? '6 4' : undefined} />
              <rect x={0} y={0} width={6} height={H} rx={3} fill={colour} opacity={proposed ? 0.5 : 1} />
              <text x={16} y={24} fontSize={13} fontWeight={600} fill="var(--label)">
                {e.name.length > 24 ? `${e.name.slice(0, 23)}…` : e.name}
              </text>
              <text x={16} y={42} fontSize={11} fill="var(--label-2)">
                {ENTITY_KINDS[e.kind]} · {e.jurisdiction}
              </text>
              <text x={16} y={57} fontSize={10.5} fill={proposed ? 'var(--caution)' : 'var(--label-3)'} fontWeight={proposed ? 600 : 400}>
                {STATUSES[e.status]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
