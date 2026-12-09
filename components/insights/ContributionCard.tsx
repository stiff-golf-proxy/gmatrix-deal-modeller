'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { contributions, INTERNATIONAL, NOT_ALLOCATED, NOT_ITEMISED, OTHER, type ContributionDimension, type ContributionPart } from '@/lib/insights/contributions';
import type { ContributionData } from '@/lib/insights/contributionsData';
import { formatNumber, formatRand, formatRandCompact } from '@/lib/format';

/** Seven slots in validated order (app/globals.css), then grey. Never cycled. */
const SLOTS = ['var(--accent)', 'var(--series-hardware)', 'var(--series-3)', 'var(--series-4)', 'var(--series-yellow)', 'var(--series-5)', 'var(--series-green)'];
/** Ink on each slot for a share printed inside the bar: near-black on yellow and aqua, white otherwise. */
const INK = ['#fff', '#fff', '#111', '#fff', '#111', '#fff', '#fff'];
const TAIL_COLOUR: Record<string, string> = { [OTHER]: 'var(--series-other)', [NOT_ALLOCATED]: 'var(--separator-strong)', [NOT_ITEMISED]: 'var(--separator-strong)' };

/** 46%, or <1% for a sliver, so nothing that exists reads as zero. */
const share = (s: number) => (s > 0 && s < 0.005 ? '<1%' : `${Math.round(s * 100)}%`);

const DIMENSIONS: { value: ContributionDimension; label: string; noun: string }[] = [
  { value: 'channel', label: 'Channel', noun: 'channel' },
  { value: 'pillar', label: 'Pillar', noun: 'pillar' },
  { value: 'product', label: 'Product', noun: 'product' },
];

/**
 * Where the pipeline comes from, as one whole split into its parts: the hero figure, a tall segmented
 * bar and the parts listed with value and share (the list doubles as the table view). Switch between
 * sales channel, strategy pillar and product, weighted by probability or not.
 */
export function ContributionCard({ data, initialDimension = 'channel', title = 'Where the pipeline comes from', allowed = ['channel', 'pillar', 'product'] }: { data: ContributionData; initialDimension?: ContributionDimension; title?: string; allowed?: ContributionDimension[] }) {
  const [dim, setDim] = useState<ContributionDimension>(initialDimension);
  const [weighted, setWeighted] = useState(true);
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { parts, total } = useMemo(() => contributions(data.deals, dim, { weighted, pillars: data.pillars, countryName: (c) => data.countries[c] ?? c }), [data, dim, weighted]);
  const colour = (p: ContributionPart, i: number) => TAIL_COLOUR[p.key] ?? SLOTS[i] ?? 'var(--series-other)';
  const ink = (p: ContributionPart, i: number) => (TAIL_COLOUR[p.key] ? 'var(--label)' : (INK[i] ?? '#fff'));
  const named = parts.filter((p) => !TAIL_COLOUR[p.key] || p.key === OTHER);
  const lead = [...named].sort((a, b) => b.value - a.value)[0];
  const unallocated = parts.find((p) => p.key === NOT_ALLOCATED);
  const dims = DIMENSIONS.filter((d) => allowed.includes(d.value));

  return (
    <section aria-labelledby="contrib-title" className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="contrib-title" className="text-headline font-semibold">
            {title}
          </h2>
          <p className="text-footnote text-label-2">
            {data.deals.length} open {data.deals.length === 1 ? 'deal' : 'deals'} · {weighted ? 'weighted by probability' : 'full value over the term'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {dims.length > 1 ? <SegmentedControl label="Split the pipeline by" value={dim} onChange={(v) => (setDim(v), setOpen(null))} segments={dims.map((d) => ({ value: d.value, label: d.label }))} /> : null}
          <SegmentedControl
            label="Value"
            value={weighted ? 'w' : 't'}
            onChange={(v) => setWeighted(v === 'w')}
            segments={[
              { value: 'w', label: 'Weighted' },
              { value: 't', label: 'Total' },
            ]}
          />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[44px] font-semibold leading-none tracking-tight sm:text-[52px]">{formatRandCompact(total)}</span>
        {lead && total > 0 ? (
          <span className="text-subhead text-label-2">
            {lead.label.length > 48 ? `${lead.label.slice(0, 46)}…` : lead.label} leads with {share(lead.share)}{unallocated && dim === 'pillar' ? ` · ${Math.round(unallocated.share * 100)}% not yet allocated` : ''}
          </span>
        ) : null}
      </div>

      {total > 0 ? (
        <>
          <div role="img" aria-label={`Pipeline by ${DIMENSIONS.find((d) => d.value === dim)!.noun}: ${parts.map((p) => `${p.label} ${Math.round(p.share * 100)}%`).join(', ')}`} className="mt-4 flex h-7 w-full gap-0.5" onMouseLeave={() => setHover(null)}>
            {parts.map((p, i) => (
              <div
                key={p.key}
                title={`${p.label}: ${formatRand(p.value)} (${Math.round(p.share * 100)}%)`}
                onMouseEnter={() => setHover(p.key)}
                className={cn('relative flex min-w-[3px] items-center overflow-hidden rounded-[4px] px-2 transition-[flex-grow,opacity] duration-500 ease-[var(--ease-spring)] motion-reduce:transition-none', hover && hover !== p.key && 'opacity-35')}
                style={{ flexGrow: Math.max(p.share, 0.0001), flexBasis: 0, background: colour(p, i) }}
              >
                {p.share >= 0.08 ? (
                  <span className="num truncate text-footnote font-semibold" style={{ color: ink(p, i) }}>
                    {Math.round(p.share * 100)}%
                  </span>
                ) : null}
              </div>
            ))}
          </div>

          <ul className="mt-5 divide-y divide-separator" onMouseLeave={() => setHover(null)}>
            {parts.map((p, i) => {
              const expandable = p.children.length > 0;
              const isOpen = open === p.key;
              const row = (
                <>
                  <span aria-hidden className="size-3 shrink-0 rounded-[3px]" style={{ background: colour(p, i) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-subhead font-medium">{p.label}</span>
                    <span className="block text-caption text-label-2">
                      {p.deals} {p.deals === 1 ? 'deal' : 'deals'}
                      {expandable ? ` · ${p.children.length} ${p.key === OTHER ? 'more' : p.key === INTERNATIONAL ? (p.children.length === 1 ? 'country' : 'countries') : p.children.length === 1 ? 'sub-set' : 'sub-sets'}` : ''}
                    </span>
                  </span>
                  <span className="hidden w-32 sm:block" aria-hidden>
                    <span className="block h-1 rounded-full bg-surface-2">
                      <span className="block h-1 rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(0, p.share) * 100}%`, background: colour(p, i) }} />
                    </span>
                  </span>
                  <span className="num w-24 shrink-0 text-right text-subhead font-semibold">{formatRandCompact(p.value)}</span>
                  <span className="num w-12 shrink-0 text-right text-subhead text-label-2">{share(p.share)}</span>
                  <ChevronRight aria-hidden className={cn('size-4 shrink-0 text-label-3 transition-transform', !expandable && 'invisible', isOpen && 'rotate-90')} />
                </>
              );
              return (
                <li key={p.key} onMouseEnter={() => setHover(p.key)}>
                  {expandable ? (
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.key)} className="flex min-h-12 w-full items-center gap-3 py-2 text-left">
                      {row}
                    </button>
                  ) : (
                    <div className="flex min-h-12 items-center gap-3 py-2">{row}</div>
                  )}
                  {isOpen ? (
                    <ul className="mb-2 ml-6 space-y-1 border-l border-separator pl-3">
                      {p.children.map((c) => (
                        <li key={c.key} className="flex items-baseline gap-3 text-footnote">
                          <span className="min-w-0 flex-1 truncate text-label-2">{c.label}</span>
                          <span className="num">{formatRand(c.value)}</span>
                          <span className="num w-12 text-right text-label-2">{share(total ? c.value / total : 0)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {dim === 'pillar' && unallocated ? (
            <p className="mt-3 text-footnote text-label-2">
              Allocate deals to pillars on each deal sheet. Pillars and sub-sets are set on{' '}
              <Link href="/strategy/regional" className="font-medium text-accent">
                Strategy → Regional
              </Link>
              .
            </p>
          ) : null}
          {dim === 'product' && parts.some((p) => p.key === NOT_ITEMISED) ? <p className="mt-3 text-footnote text-label-2">Not itemised: estimates and opportunity models without quote lines.</p> : null}
        </>
      ) : (
        <p className="mt-4 text-subhead text-label-2">No open pipeline value yet.</p>
      )}
      <p className="sr-only">Total {formatNumber(total)} rand.</p>
    </section>
  );
}
