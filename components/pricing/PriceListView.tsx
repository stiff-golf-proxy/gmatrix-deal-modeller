'use client';

import { useMemo, useState } from 'react';
import { NumberField } from '@/components/ui/NumberField';
import { SearchField } from '@/components/ui/SearchField';
import { cn } from '@/components/ui/cn';
import { formatNumber, formatRand } from '@/lib/format';
import { tierIndex, type PriceList, type Tier, type TieredItem } from '@/lib/pricing/pricelist';

const matches = (q: string, ...fields: (string | undefined)[]) => !q || fields.some((f) => f?.toLowerCase().includes(q));

/** The price list, with a quantity box that picks out the tier that applies and totals each line. */
export function PriceListView({ list }: { list: PriceList }) {
  const [query, setQuery] = useState('');
  const [qty, setQty] = useState(0);
  const [category, setCategory] = useState<string>('All');
  const q = query.trim().toLowerCase();

  const categories = useMemo(() => ['All', ...Array.from(new Set(list.devices.items.map((i) => i.category)))], [list]);
  const devices = list.devices.items.filter((i) => (category === 'All' || i.category === category) && matches(q, i.code, i.name, i.category));
  const subs = list.subscriptions.items.filter((i) => matches(q, i.code, i.name));
  const subsFlat = list.subscriptions.flat.filter((i) => matches(q, i.code, i.name));
  const stations = list.baseStations.items.filter((i) => matches(q, i.code, i.name, i.detail));
  const nothing = devices.length + subs.length + subsFlat.length + stations.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card md:flex-row md:items-center">
        <div className="w-full md:flex-1">
          <SearchField value={query} onChange={setQuery} placeholder="Search code or product" label="Search the price list" />
        </div>
        <NumberField label="Quantity" value={qty} onChange={setQty} integer decimals={0} max={1_000_000} hint="Shows the tier and line total" className="md:w-56" />
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Device category">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={cn('min-h-9 rounded-full px-3 text-subhead font-medium transition-colors', category === c ? 'bg-accent text-white' : 'bg-surface text-label shadow-card hover:bg-surface-2')}
          >
            {c}
          </button>
        ))}
      </div>

      {nothing ? <p className="px-4 text-body text-label-2">Nothing matches “{query}”.</p> : null}

      {devices.length ? <TieredTable title="Devices" caption="Per unit, by order quantity." tiers={list.devices.tiers} items={devices} qty={qty} showCategory={category === 'All'} /> : null}

      {subs.length || subsFlat.length ? (
        <section className="space-y-1.5">
          {subs.length ? <TieredTable title="Sigfox subscriptions" caption={`${list.subscriptions.note} Prices are ${list.subscriptions.unit}.`} tiers={list.subscriptions.tiers} items={subs} qty={qty} unitSuffix="/yr" /> : null}
          {subsFlat.map((f) => (
            <p key={f.code} className="px-4 text-footnote text-label-2">
              <span className="font-medium text-label">{f.code}</span> {f.name}: {formatRand(f.price, 2)} ({f.detail?.toLowerCase()}).
            </p>
          ))}
        </section>
      ) : null}

      {stations.length ? (
        <section className="space-y-1.5">
          <SectionHead title="Sigfox base stations" caption={list.baseStations.note} />
          <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {stations.map((s) => (
              <div key={s.code} className="flex min-h-11 items-center justify-between gap-4 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-body text-label">{s.name}</p>
                  <p className="text-footnote text-label-2">
                    {s.code}
                    {s.detail ? ` · ${s.detail}` : ''}
                  </p>
                </div>
                <p className="num shrink-0 text-right text-body font-semibold text-label">{formatRand(s.price, 2)}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-1.5">
        <SectionHead title="Terms that go with this list" />
        <div className="grid gap-3 sm:grid-cols-2">
          {list.terms.map((t) => (
            <div key={t.heading} className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
              <p className="text-subhead font-semibold text-label">{t.heading}</p>
              <p className="mt-1 text-footnote text-label-2">{t.text}</p>
            </div>
          ))}
        </div>
        <p className="px-4 pt-1 text-footnote text-label-2">Controlling documents: {list.controllingDocuments.join(' · ')}.</p>
      </section>
    </div>
  );
}

function SectionHead({ title, caption }: { title: string; caption?: string }) {
  return (
    <div className="px-4">
      <h2 className="text-footnote uppercase tracking-[0.02em] text-label-2">{title}</h2>
      {caption ? <p className="text-footnote text-label-2">{caption}</p> : null}
    </div>
  );
}

function TieredTable({ title, caption, tiers, items, qty, showCategory, unitSuffix = '' }: { title: string; caption: string; tiers: Tier[]; items: TieredItem[]; qty: number; showCategory?: boolean; unitSuffix?: string }) {
  const active = qty > 0 ? tierIndex(tiers, qty) : -1;
  return (
    <section className="space-y-1.5">
      <SectionHead title={title} caption={active >= 0 ? `${caption} ${formatNumber(qty)} falls in the ${tiers[active]?.label} tier.` : caption} />
      <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="border-b border-separator text-footnote text-label-2">
              <th scope="col" className="px-4 py-2.5 font-medium">
                Product
              </th>
              {tiers.map((t, i) => (
                <th key={t.label} scope="col" className={cn('num px-3 py-2.5 text-right font-medium', i === active && 'bg-accent-soft text-accent')}>
                  {t.label}
                </th>
              ))}
              {active >= 0 ? (
                <th scope="col" className="num px-4 py-2.5 text-right font-medium text-label">
                  {formatNumber(qty)} units
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="[&>tr+tr]:border-t [&>tr+tr]:border-separator">
            {items.map((item) => (
              <tr key={item.code}>
                <th scope="row" className="px-4 py-2.5 font-normal">
                  <span className="block text-body text-label">{item.name}</span>
                  <span className="block text-footnote text-label-2">
                    {item.code}
                    {showCategory ? ` · ${item.category}` : ''}
                  </span>
                </th>
                {item.prices.map((p, i) => (
                  <td key={i} className={cn('num whitespace-nowrap px-3 py-2.5 text-right text-body', i === active ? 'bg-accent-soft font-semibold text-label' : 'text-label-2')}>
                    {formatRand(p, 2)}
                    {unitSuffix && i === active ? <span className="text-footnote font-normal text-label-2">{unitSuffix}</span> : null}
                  </td>
                ))}
                {active >= 0 ? (
                  <td className="num whitespace-nowrap px-4 py-2.5 text-right text-body font-semibold text-label">
                    {formatRand((item.prices[active] ?? 0) * qty, 2)}
                    {unitSuffix ? <span className="text-footnote font-normal text-label-2">{unitSuffix}</span> : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
