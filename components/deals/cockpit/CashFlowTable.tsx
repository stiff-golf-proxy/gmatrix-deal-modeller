'use client';

import { cn } from '@/components/ui/cn';
import type { ScenarioResult } from '@/lib/engine';
import { formatRand } from '@/lib/format';

/** Month-by-month cash flow for one scenario; the peak-cash month and the payback month are tinted. */
export function CashFlowTable({ result }: { result: ScenarioResult }) {
  const cols = [
    ['Hardware in', (m: ScenarioResult['months'][number]) => m.inflowHardware],
    ['Annuity in', (m: ScenarioResult['months'][number]) => m.inflowAnnuity],
    ['Out', (m: ScenarioResult['months'][number]) => -m.outflow],
    ['Net', (m: ScenarioResult['months'][number]) => m.net],
    ['Cumulative', (m: ScenarioResult['months'][number]) => m.cumulative],
  ] as const;
  return (
    <div className="max-h-[480px] overflow-auto rounded-[var(--radius-card)] bg-surface shadow-card">
      <table className="w-full min-w-[560px] text-subhead">
        <caption className="sr-only">Monthly cash flow, rand excluding VAT</caption>
        <thead className="glass sticky top-0">
          <tr className="text-footnote text-label-2">
            <th scope="col" className="px-4 py-2.5 text-left font-medium">
              Month
            </th>
            {cols.map(([h]) => (
              <th key={h} scope="col" className="px-4 py-2.5 text-right font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-separator">
          {result.months.map((m) => (
            <tr key={m.month} className={cn(m.month === result.peakCashMonth && 'bg-caution-soft', m.month === result.paybackMonth && result.paybackMonth > 0 && 'bg-positive-soft')}>
              <th scope="row" className="num px-4 py-2 text-left font-normal text-label-2">
                {m.month}
                {m.month === result.peakCashMonth ? <span className="sr-only"> (peak cash need)</span> : null}
              </th>
              {cols.map(([h, f]) => {
                const v = f(m);
                return (
                  <td key={h} className={cn('num px-4 py-2 text-right', v < 0 && 'text-negative', h === 'Cumulative' && 'font-medium')}>
                    {Math.abs(v) < 0.005 ? '—' : formatRand(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
