'use client';

import { geoCentroid, geoNaturalEarth1, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { Globe2, MapPin, Minus, Plus, RotateCcw, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import world from 'world-atlas/countries-110m.json';
import { Badge } from '@/components/ui/Badge';
import { Card, Stat } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { alpha2FromNumeric, countryName } from '@/lib/geo/countries';
import { byCountry, networkTotals, placeLabel, type NetworkReseller, type ResellerStatus } from '@/lib/strategy/network';

const W = 960;
const H = 500;
const MAX_ZOOM = 8;

type Filter = 'ALL' | 'ACTIVE' | 'PROSPECT';
type CountryFeature = Feature<Geometry, { name: string }> & { code: string | null };

const STATUS_LABEL: Record<ResellerStatus, string> = { ACTIVE: 'Active', PROSPECT: 'Prospect', SUSPENDED: 'Suspended', TERMINATED: 'Terminated' };
const STATUS_TONE: Record<ResellerStatus, 'positive' | 'caution' | 'negative' | 'neutral'> = { ACTIVE: 'positive', PROSPECT: 'caution', SUSPENDED: 'negative', TERMINATED: 'neutral' };
/** Country fill and pin colour by status. Colour is never the only cue: the side panel and list carry labels. */
const FILL: Record<ResellerStatus, string> = { ACTIVE: 'var(--positive-soft)', PROSPECT: 'var(--caution-soft)', SUSPENDED: 'var(--negative-soft)', TERMINATED: 'var(--surface-2)' };
const INK: Record<ResellerStatus, string> = { ACTIVE: 'var(--positive)', PROSPECT: 'var(--caution)', SUSPENDED: 'var(--negative)', TERMINATED: 'var(--label-3)' };

const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const COUNTRIES: CountryFeature[] = (feature(topo, topo.objects.countries) as FeatureCollection<Geometry, { name: string }>).features
  .filter((f) => f.properties.name !== 'Antarctica')
  .map((f) => ({ ...f, code: alpha2FromNumeric(f.id) }));
const projection = geoNaturalEarth1().fitExtent([[8, 8], [W - 8, H - 8]], { type: 'FeatureCollection', features: COUNTRIES });
const path = geoPath(projection);
const PATHS = COUNTRIES.map((f) => ({ code: f.code, name: f.properties.name, d: path(f) ?? '' }));
const CENTROIDS = new Map(COUNTRIES.filter((f) => f.code).map((f) => [f.code as string, geoCentroid(f)]));

/** Where a reseller's pin goes: its own coordinates, else the middle of its country. */
function pinFor(r: NetworkReseller): [number, number] | null {
  const lonLat: [number, number] | undefined = r.latitude != null && r.longitude != null ? [r.longitude, r.latitude] : r.country ? CENTROIDS.get(r.country) : undefined;
  return lonLat ? (projection(lonLat) as [number, number] | null) : null;
}

interface View { k: number; x: number; y: number }
const HOME: View = { k: 1, x: 0, y: 0 };

function clampView(v: View): View {
  const k = Math.min(MAX_ZOOM, Math.max(1, v.k));
  return { k, x: Math.min(0, Math.max(W - W * k, v.x)), y: Math.min(0, Math.max(H - H * k, v.y)) };
}

export function NetworkMap({ resellers }: { resellers: NetworkReseller[] }) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [selected, setSelected] = useState<{ kind: 'country'; code: string } | { kind: 'reseller'; id: string } | null>(null);
  const [hover, setHover] = useState<{ label: string; detail: string; x: number; y: number } | null>(null);
  const [view, setView] = useState<View>(HOME);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  const shown = useMemo(() => (filter === 'ALL' ? resellers : resellers.filter((r) => r.status === filter)), [resellers, filter]);
  const countries = useMemo(() => byCountry(shown), [shown]);
  const summary = useMemo(() => new Map(countries.map((c) => [c.country, c])), [countries]);
  const totals = useMemo(() => networkTotals(resellers), [resellers]);
  const pins = useMemo(() => shown.map((r) => ({ r, xy: pinFor(r) })).filter((p): p is { r: NetworkReseller; xy: [number, number] } => !!p.xy), [shown]);

  /** Screen point → SVG viewBox point (the SVG scales with its container). */
  const toSvg = (clientX: number, clientY: number) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0, scale: 1 };
    const scale = W / box.width;
    return { x: (clientX - box.left) * scale, y: (clientY - box.top) * scale, scale };
  };
  const zoomAt = (factor: number, px = W / 2, py = H / 2) =>
    setView((v) => {
      const k = Math.min(MAX_ZOOM, Math.max(1, v.k * factor));
      const f = k / v.k;
      return clampView({ k, x: px - (px - v.x) * f, y: py - (py - v.y) * f });
    });
  const onWheel = (e: ReactWheelEvent) => {
    if (!e.ctrlKey && !e.metaKey && view.k === 1 && e.deltaY > 0) return; // let the page scroll past an unzoomed map
    const p = toSvg(e.clientX, e.clientY);
    zoomAt(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y);
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) (e.currentTarget as Element).setPointerCapture(e.pointerId);
    d.moved = true;
    setHover(null);
    const { scale } = toSvg(0, 0);
    setView((v) => clampView({ ...v, x: d.vx + dx * scale, y: d.vy + dy * scale }));
  };
  const endDrag = () => {
    setTimeout(() => (drag.current = null), 0); // keep `moved` for the click that follows a drag
  };
  const clicked = (fn: () => void) => () => {
    if (drag.current?.moved) return;
    fn();
  };
  const showTip = (e: ReactPointerEvent, label: string, detail: string) => {
    if (drag.current?.moved) return;
    const box = svgRef.current?.getBoundingClientRect();
    if (box) setHover({ label, detail, x: e.clientX - box.left, y: e.clientY - box.top });
  };

  const focusCountry = (code: string) => {
    setSelected({ kind: 'country', code });
    const c = CENTROIDS.get(code);
    const xy = c && projection(c);
    if (xy) setView(clampView({ k: Math.max(view.k, 3), x: W / 2 - xy[0] * Math.max(view.k, 3), y: H / 2 - xy[1] * Math.max(view.k, 3) }));
  };

  const panelResellers = selected?.kind === 'country' ? shown.filter((r) => r.country === selected.code) : selected?.kind === 'reseller' ? resellers.filter((r) => r.id === selected.id) : [];
  const panelTitle = selected?.kind === 'country' ? countryName(selected.code) : panelResellers[0]?.name;
  const unplaced = shown.filter((r) => !r.country);

  if (!resellers.length) {
    return (
      <Card>
        <EmptyState icon={Globe2} title="No resellers yet" message="Add a reseller with a country and it appears on this map." action={<Link href="/resellers" className="text-accent">Go to Resellers</Link>} />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="grid grid-cols-2 gap-5 sm:grid-cols-4">
        <Stat label="Countries" value={totals.countries} detail={totals.unplaced ? `${totals.unplaced} reseller${totals.unplaced === 1 ? '' : 's'} without a country` : 'with a reseller'} />
        <Stat label="Resellers" value={totals.resellers} detail={`${totals.active} active · ${totals.prospects} prospect${totals.prospects === 1 ? '' : 's'}`} />
        <Stat label="Open deals" value={totals.openDeals} detail="through resellers" />
        <Stat label="Signed deals" value={totals.wonDeals} tone={totals.wonDeals ? 'positive' : undefined} detail="through resellers" />
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl<Filter>
            label="Show resellers"
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setSelected(null);
            }}
            segments={[{ value: 'ALL', label: 'All' }, { value: 'ACTIVE', label: 'Active' }, { value: 'PROSPECT', label: 'Prospects' }]}
          />
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-footnote text-label-2" aria-label="Legend">
            {(['ACTIVE', 'PROSPECT', 'SUSPENDED'] as const).map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span className="size-3 rounded-sm border" style={{ background: FILL[s], borderColor: INK[s] }} aria-hidden />
                {STATUS_LABEL[s]}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full border-2 border-surface" style={{ background: 'var(--accent)' }} aria-hidden />
              Reseller
            </li>
          </ul>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="relative min-w-0 flex-1 overflow-hidden rounded-[var(--radius-control)] bg-bg">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className={cn('block h-auto w-full touch-none select-none', view.k > 1 ? 'cursor-grab active:cursor-grabbing' : '')}
              role="img"
              aria-label={`World map of the reseller network: ${countries.map((c) => `${countryName(c.country)} (${c.resellers})`).join(', ') || 'no countries'}`}
              onWheel={onWheel}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onPointerLeave={() => setHover(null)}
            >
              <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                <rect width={W} height={H} fill="transparent" onClick={clicked(() => setSelected(null))} />
                {PATHS.map((p, i) => {
                  const s = p.code ? summary.get(p.code) : undefined;
                  const isSel = selected?.kind === 'country' && selected.code === p.code;
                  return (
                    <path
                      key={p.code ?? `x${i}`}
                      d={p.d}
                      fill={s ? FILL[s.status] : 'var(--surface-2)'}
                      stroke={isSel ? 'var(--accent)' : s ? INK[s.status] : 'var(--separator-strong)'}
                      strokeWidth={(isSel ? 1.6 : s ? 0.9 : 0.4) / view.k}
                      vectorEffect="non-scaling-stroke"
                      className={s ? 'cursor-pointer' : undefined}
                      onPointerMove={(e) => showTip(e, countryName(p.code ?? '') || p.name, s ? `${s.resellers} reseller${s.resellers === 1 ? '' : 's'} · ${STATUS_LABEL[s.status]}` : 'No reseller')}
                      onClick={clicked(() => (s && p.code ? focusCountry(p.code) : setSelected(null)))}
                    />
                  );
                })}
                {pins.map(({ r, xy }) => {
                  const isSel = (selected?.kind === 'reseller' && selected.id === r.id) || (selected?.kind === 'country' && selected.code === r.country);
                  return (
                    <g key={r.id} transform={`translate(${xy[0]} ${xy[1]}) scale(${1 / view.k})`} className="cursor-pointer" onPointerMove={(e) => showTip(e, r.name, placeLabel(r, countryName(r.country ?? '')))} onClick={clicked(() => setSelected({ kind: 'reseller', id: r.id }))}>
                      <circle r={isSel ? 14 : 11} fill="var(--accent)" opacity={0.18} />
                      <circle r={isSel ? 7 : 5.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
                      <title>{r.name}</title>
                    </g>
                  );
                })}
              </g>
            </svg>

            {hover ? (
              <div className="pointer-events-none absolute z-10 max-w-56 -translate-x-1/2 -translate-y-full rounded-lg bg-elevated px-3 py-2 text-footnote shadow-card" style={{ left: hover.x, top: hover.y - 10 }}>
                <div className="font-semibold text-label">{hover.label}</div>
                <div className="text-label-2">{hover.detail}</div>
              </div>
            ) : null}

            <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-[var(--radius-control)] bg-surface shadow-card">
              <button type="button" aria-label="Zoom in" className="flex size-9 items-center justify-center text-label hover:bg-surface-2 disabled:text-label-3" disabled={view.k >= MAX_ZOOM} onClick={() => zoomAt(1.5)}>
                <Plus className="size-4" aria-hidden />
              </button>
              <button type="button" aria-label="Zoom out" className="flex size-9 items-center justify-center border-t border-separator text-label hover:bg-surface-2 disabled:text-label-3" disabled={view.k <= 1} onClick={() => zoomAt(1 / 1.5)}>
                <Minus className="size-4" aria-hidden />
              </button>
              <button type="button" aria-label="Reset map" className="flex size-9 items-center justify-center border-t border-separator text-label hover:bg-surface-2 disabled:text-label-3" disabled={view === HOME} onClick={() => setView(HOME)}>
                <RotateCcw className="size-4" aria-hidden />
              </button>
            </div>
            <p className="pointer-events-none absolute bottom-2 left-3 hidden text-caption text-label-3 sm:block">Scroll or use + / − to zoom, drag to move, click a country or pin.</p>
          </div>

          <aside className="lg:w-72 lg:shrink-0" aria-live="polite">
            {selected && panelResellers.length ? (
              <div className="space-y-3 rounded-[var(--radius-control)] bg-surface-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-headline font-semibold">{panelTitle}</h2>
                  <button type="button" aria-label="Close" className="-m-1 rounded p-1 text-label-2 hover:text-label" onClick={() => setSelected(null)}>
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                <ul className="space-y-3">
                  {panelResellers.map((r) => (
                    <li key={r.id} className="space-y-1.5 rounded-lg bg-surface p-3">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/resellers/${r.id}`} className="font-semibold text-accent hover:underline">{r.name}</Link>
                        <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                      </div>
                      <div className="flex items-center gap-1 text-footnote text-label-2">
                        <MapPin className="size-3.5 shrink-0" aria-hidden />
                        {placeLabel(r, countryName(r.country ?? '')) || 'No location'}
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-footnote">
                        <dt className="text-label-2">Territory</dt>
                        <dd>{r.territory ?? '—'}{r.exclusivity ? ' (exclusive)' : ''}</dd>
                        <dt className="text-label-2">Account manager</dt>
                        <dd>{r.accountManager ?? '—'}</dd>
                        <dt className="text-label-2">Deals</dt>
                        <dd className="num">{r.openDeals} open · {r.wonDeals} signed</dd>
                      </dl>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-[var(--radius-control)] bg-surface-2 p-4 text-subhead text-label-2">
                <p className="font-semibold text-label">Pick a country or pin</p>
                <p className="mt-1">See who sells for us there, their status, territory and deals.</p>
              </div>
            )}
          </aside>
        </div>
      </Card>

      <Card className="p-0">
        <h2 className="px-5 pb-2 pt-4 text-headline font-semibold">By country</h2>
        {countries.length ? (
          <ul className="divide-y divide-separator">
            {countries.map((c) => (
              <li key={c.country}>
                <button type="button" className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-left hover:bg-surface-2" onClick={() => focusCountry(c.country)}>
                  <span className="min-w-0 flex-1 font-medium">{countryName(c.country)}</span>
                  <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                  <span className="num w-full text-footnote text-label-2 sm:w-auto">
                    {c.resellers} reseller{c.resellers === 1 ? '' : 's'} · {c.openDeals} open deal{c.openDeals === 1 ? '' : 's'}{c.exclusive ? ' · exclusive territory' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-subhead text-label-2">No resellers match this filter.</p>
        )}
        {unplaced.length ? (
          <p className="border-t border-separator px-5 py-3 text-footnote text-label-2">
            Not on the map (no country set): {unplaced.map((r, i) => (
              <span key={r.id}>
                {i ? ', ' : ''}
                <Link href={`/resellers/${r.id}`} className="text-accent hover:underline">{r.name}</Link>
              </span>
            ))}
          </p>
        ) : null}
      </Card>
    </div>
  );
}
