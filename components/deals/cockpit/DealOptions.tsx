'use client';

import { Copy, Eye, Star } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { rentalFeeOf, salePriceOf, unitsOf } from '@/lib/deals/cockpit';
import type { ScenarioDraft } from '@/lib/deals/scenario';
import type { ScenarioResult } from '@/lib/engine';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';

export interface OptionRow {
  draft: ScenarioDraft;
  result: ScenarioResult | null;
}

const STRUCTURE: Record<ScenarioDraft['type'], string> = { SALE: 'Sale', RENTAL: 'Service (lease)', CUSTOM: 'Custom schedule' };

/** Monthly fee per unit on a sale that bills service fees (reseller-style "buy plus monthly"). */
function saleMonthlyOf(d: ScenarioDraft): number {
  const q = d.lines.reduce((s, l) => s + l.quantity, 0);
  return q > 0 ? d.lines.reduce((s, l) => s + l.monthlyFee * l.quantity, 0) / q : 0;
}

/** What the customer pays, in one line: "R 3 110 + R 40 /month", "R 133 /month". */
export function priceText(d: ScenarioDraft): string {
  if (d.type === 'SALE') {
    const monthly = d.saleServiceFees ? saleMonthlyOf(d) : 0;
    return `${formatRand(salePriceOf(d))}${monthly > 0 ? ` + ${formatRand(monthly)} /month` : ''}`;
  }
  if (d.type === 'RENTAL') return `${formatRand(rentalFeeOf(d))} /month`;
  return '—';
}

const gp = (value: number, margin: number | null) => (
  <>
    <span className="num block font-semibold">{formatRand(value)}</span>
    <span className="num block text-caption text-label-2">{margin === null ? '—' : formatPercent(margin)}</span>
  </>
);

/**
 * Every commercial option on the deal side by side — structure, units, price, and gross profit on the
 * sale and on the service element — so the options can be compared and picked on the main screen.
 * A row's eye puts it in the comparison below; the star makes it the option used for the proposal.
 */
export function DealOptions({
  rows,
  shownIds,
  selectedId,
  editable,
  busy,
  onShow,
  onStar,
  onDuplicate,
}: {
  rows: OptionRow[];
  shownIds: string[];
  selectedId: string;
  editable: boolean;
  busy: boolean;
  onShow: (d: ScenarioDraft) => void;
  onStar: (id: string) => void;
  onDuplicate: (d: ScenarioDraft) => void;
}) {
  if (rows.length < 2) return null;
  const best = Math.max(...rows.map((r) => r.result?.grossProfit.total ?? -Infinity));
  return (
    <section aria-label="Deal options" className="mb-6 overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
      <header className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 sm:px-5">
        <h2 className="text-headline font-semibold">Deal options</h2>
        <p className="text-footnote text-label-2">Pick the options to compare below. The star is the one used for the proposal. All figures exclude VAT.</p>
      </header>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[860px] text-subhead">
          <thead>
            <tr className="border-b border-separator text-left text-caption text-label-2">
              <th className="px-4 py-2 font-medium sm:pl-5">Option</th>
              <th className="px-2 py-2 text-right font-medium">Units</th>
              <th className="px-2 py-2 text-right font-medium">Price per unit</th>
              <th className="px-2 py-2 text-right font-medium">Sale GP</th>
              <th className="px-2 py-2 text-right font-medium">Service GP</th>
              <th className="px-2 py-2 text-right font-medium">Total GP</th>
              <th className="px-2 py-2 text-right font-medium">Contract value</th>
              <th className="px-2 py-2 text-right font-medium">Peak cash</th>
              <th className="py-2 pl-2 pr-4 sm:pr-5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ draft: d, result: r }) => {
              const on = shownIds.includes(d.id);
              const starred = d.id === selectedId;
              return (
                <tr key={d.id} className={cn('border-b border-separator last:border-0', on && 'bg-accent-soft/40')}>
                  <td className="px-4 py-2.5 sm:pl-5">
                    <button type="button" onClick={() => onShow(d)} className="text-left">
                      <span className="block font-semibold text-label">{d.name}</span>
                      <span className="block text-caption text-label-2">
                        {STRUCTURE[d.type]} · {d.termMonths} months{on ? ' · compared below' : ''}
                      </span>
                    </button>
                  </td>
                  <td className="num px-2 py-2.5 text-right">{formatNumber(unitsOf(d), 0)}</td>
                  <td className="num px-2 py-2.5 text-right">{priceText(d)}</td>
                  {r ? (
                    <>
                      <td className="px-2 py-2.5 text-right">{r.revenue.hardware ? gp(r.grossProfit.hardware, r.grossMargin.hardware) : <span className="text-label-3">—</span>}</td>
                      <td className="px-2 py-2.5 text-right">{r.revenue.annuity ? gp(r.grossProfit.annuity, r.grossMargin.annuity) : <span className="text-label-3">—</span>}</td>
                      <td className={cn('px-2 py-2.5 text-right', r.grossProfit.total === best && 'text-positive')}>{gp(r.grossProfit.total, r.grossMargin.total)}</td>
                      <td className="num px-2 py-2.5 text-right">{formatRand(r.tcv)}</td>
                      <td className="num px-2 py-2.5 text-right">{formatRand(r.peakCashRequirement)}</td>
                    </>
                  ) : (
                    <td colSpan={5} className="px-2 py-2.5 text-right text-footnote text-label-2">
                      Can’t be calculated yet
                    </td>
                  )}
                  <td className="py-2.5 pl-2 pr-4 sm:pr-5">
                    <span className="flex items-center justify-end gap-0.5">
                      <button type="button" onClick={() => onShow(d)} disabled={on} aria-label={`Compare ${d.name}`} title={on ? 'Compared below' : 'Compare below'} className={cn('flex size-9 items-center justify-center rounded-full', on ? 'text-accent' : 'text-label-2 hover:bg-surface-2')}>
                        <Eye className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStar(d.id)}
                        disabled={!editable || starred}
                        aria-pressed={starred}
                        aria-label={starred ? `${d.name} is used for the proposal` : `Use ${d.name} for the proposal`}
                        className={cn('flex size-9 items-center justify-center rounded-full', starred ? 'text-accent' : 'text-label-3 hover:bg-surface-2 hover:text-label')}
                      >
                        <Star className={cn('size-4', starred && 'fill-current')} aria-hidden />
                      </button>
                      {editable ? (
                        <button type="button" disabled={busy} onClick={() => onDuplicate(d)} aria-label={`Copy ${d.name} as a new option`} title="Copy as a new option" className="flex size-9 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
                          <Copy className="size-4" aria-hidden />
                        </button>
                      ) : null}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
