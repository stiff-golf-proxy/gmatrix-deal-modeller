import { cn } from '@/components/ui/cn';
import { formatNumber, formatRand } from '@/lib/format';
import { describeQuantity, OFFER_GROUP_LABEL, type OfferLine, type ProgrammeOffer } from '@/lib/proposal/programme';

const price = (l: OfferLine) => formatRand(l.price, l.price % 1 ? 2 : 0);
const range = (a: number, b: number) => (a === b ? `Month ${a}` : `Months ${a}–${b}`);

/** The opportunity model's offer in the on-screen proposal and Customer mode. Customer-facing figures only. */
export function ProgrammeOfferView({ offer: o, big }: { offer: ProgrammeOffer; big: boolean }) {
  const groups = [...new Set(o.lines.map((l) => l.group))];
  const units = o.rollout.reduce((t, r) => t + r.units, 0);
  return (
    <div className="space-y-8">
      <section aria-label="Summary" className="flex flex-wrap gap-x-12 gap-y-4 rounded-[var(--radius-card)] bg-surface-2 p-5">
        <Figure big={big} value={formatRand(o.totalValue)} label={`indicative value over ${o.horizonMonths} months, excl. VAT`} />
        <Figure big={big} value={formatRand(o.firstYearValue)} label="invoiced in the first 12 months" />
        {units > 0 ? <Figure big={big} value={formatNumber(units)} label={`${o.unitLabel} in the rollout`} /> : null}
      </section>

      {groups.map((g) => (
        <section key={g} aria-label={OFFER_GROUP_LABEL[g]}>
          <h2 className="mb-2 text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">{OFFER_GROUP_LABEL[g]}</h2>
          <div className="overflow-x-auto">
            <table className={cn('w-full min-w-[36rem] table-fixed', big ? 'text-body' : 'text-subhead')}>
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[17%]" />
                <col className="w-[11%]" />
                <col />
              </colgroup>
              <thead className="text-left text-footnote text-label-2">
                <tr className="border-b border-separator">
                  <th className="py-2 pr-3 font-medium">Item</th>
                  <th className="py-2 pr-3 text-right font-medium">Price</th>
                  <th className="py-2 pr-3 text-right font-medium">Quantity</th>
                  <th className="py-2 pl-3 font-medium">Terms</th>
                </tr>
              </thead>
              <tbody>
                {o.lines
                  .filter((l) => l.group === g)
                  .map((l) => (
                    <tr key={l.key} className="border-b border-separator align-top last:border-0">
                      <td className="py-2.5 pr-3 font-medium">{l.label}</td>
                      <td className="num whitespace-nowrap py-2.5 pr-3 text-right">
                        {price(l)}
                        <span className="block text-footnote font-normal text-label-2">{l.basis}</span>
                      </td>
                      <td className="num py-2.5 pr-3 text-right">{describeQuantity(l.quantity)}</td>
                      <td className="py-2.5 pl-3 text-footnote text-label-2">{l.terms}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {o.rollout.length || o.milestones.length ? (
        <div className="grid gap-6 md:grid-cols-2">
          {o.rollout.length ? (
            <section aria-label="Rollout">
              <h2 className="mb-2 text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">Rollout</h2>
              <ol className="space-y-1.5 text-subhead">
                {o.rollout.map((r, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>
                      <span className="text-label-2">{range(r.fromMonth, r.toMonth)} · </span>
                      {r.label}
                    </span>
                    {r.units ? <span className="num shrink-0 whitespace-nowrap text-label-2">{formatNumber(r.units)} {o.unitLabel}</span> : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {o.milestones.length ? (
            <section aria-label="Milestones">
              <h2 className="mb-2 text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">Milestones</h2>
              <ol className="space-y-1.5 text-subhead">
                {o.milestones.map((m, i) => (
                  <li key={i}>
                    <span className="text-label-2">Month {m.month} · </span>
                    {m.label}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Figure({ value, label, big }: { value: string; label: string; big: boolean }) {
  return (
    <div>
      <div className={cn('num font-semibold tracking-tight', big ? 'text-[40px] leading-[46px]' : 'text-title-1')}>{value}</div>
      <div className="text-footnote text-label-2">{label}</div>
    </div>
  );
}
