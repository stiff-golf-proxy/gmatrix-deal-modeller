import { Check } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { formatMonths, formatPercent, formatRand } from '@/lib/format';
import type { ProposalModel, ProposalOption } from '@/lib/proposal/model';
import { ProgrammeOfferView } from './ProgrammeOfferView';

/**
 * The customer proposal on screen. `present` is Customer mode: bigger figures for a laptop or iPad
 * in a meeting. Renders only the customer-facing ProposalModel — internal figures can't leak.
 */
export function ProposalView({ model: m, variant = 'preview' }: { model: ProposalModel; variant?: 'preview' | 'present' }) {
  const big = variant === 'present';
  return (
    <article className={cn('mx-auto rounded-[var(--radius-sheet)] bg-surface shadow-card', big ? 'max-w-5xl space-y-12 p-6 sm:p-12' : 'space-y-8 p-6 sm:p-8')}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/gmatrix-mark.png" alt="" className={big ? 'h-12 w-auto' : 'h-9 w-auto'} />
          <span className={cn('font-semibold', big ? 'text-title-2' : 'text-headline')}>{m.companyName}</span>
        </div>
        <div className="text-right text-footnote text-label-2">
          Proposal {m.reference}
          <br />
          {m.issuedOn} · valid until {m.validUntil}
        </div>
      </header>

      <section>
        <div className="text-subhead text-label-2">Prepared for {m.customer.name}</div>
        <h1 className={cn('mt-1 font-bold tracking-tight [text-wrap:balance]', big ? 'text-[44px] leading-[52px]' : 'text-title-1')}>{m.title}</h1>
        {m.intro ? <p className={cn('mt-3 max-w-[65ch] text-label-2', big ? 'text-title-3 font-normal' : 'text-body')}>{m.intro}</p> : null}
      </section>

      {m.options.length ? (
        <section aria-label="Options" className={cn('grid gap-4', m.options.length >= 3 ? 'md:grid-cols-3' : m.options.length === 2 ? 'md:grid-cols-2' : '')}>
          {m.options.map((o) => (
            <OptionCard key={o.id} o={o} big={big} />
          ))}
        </section>
      ) : m.programme ? (
        <ProgrammeOfferView offer={m.programme} big={big} />
      ) : (
        <p className="text-subhead text-label-2">Add products to a scenario to show options here.</p>
      )}

      {m.roi || m.tco ? (
        <div className={cn('grid gap-4', m.roi && m.tco ? 'lg:grid-cols-[1.25fr_1fr]' : '')}>
          {m.roi ? (
            <section aria-label="Your return" className="rounded-[var(--radius-card)] bg-surface-2 p-5">
              <h2 className="text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">Your return</h2>
              <div className="mt-3 flex flex-wrap gap-x-10 gap-y-4">
                <Figure big={big} value={m.roi.roiPct === null ? '—' : formatPercent(m.roi.roiPct, 0)} label="return on the service" />
                <Figure big={big} value={formatRand(m.roi.annualSaving)} label="expected saving a year" />
                <Figure big={big} value={m.roi.paybackMonth === null ? 'Beyond term' : `Month ${m.roi.paybackMonth}`} label="payback" />
              </div>
              <p className="mt-4 text-footnote text-label-2">
                Based on {formatRand(m.roi.annualTheftCost)} a year of current theft costs ({m.roi.lines.map((l) => l.label.toLowerCase()).join(', ')}) and an assumed {m.roi.reductionPct}% reduction. Over {formatMonths(m.roi.termMonths)} that is a net benefit of {formatRand(m.roi.netBenefit)}.
              </p>
            </section>
          ) : null}
          {m.tco ? (
            <section aria-label="Buy versus service" className="rounded-[var(--radius-card)] bg-surface-2 p-5">
              <h2 className="text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">Buy vs service over {m.tco.termMonths} months</h2>
              <TcoBars buy={m.tco.buyTotal} service={m.tco.serviceTotal} />
              <ul className="mt-3 grid gap-1 text-footnote text-label-2 sm:grid-cols-2">
                {m.tco.serviceIncludes.map((i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-positive" aria-hidden />
                    {i}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-footnote text-label-2">The service includes all of the above. Buying covers the devices and platform access only.</p>
            </section>
          ) : null}
        </div>
      ) : null}

      <section aria-label="Key terms" className="border-t border-separator pt-5">
        <h2 className="mb-2 text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">Key terms</h2>
        <ul className="space-y-1 text-footnote text-label-2">
          {m.keyTerms.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
    </article>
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

function OptionCard({ o, big }: { o: ProposalOption; big: boolean }) {
  const headline =
    o.monthly && o.headlineUnitMonthly !== null
      ? { value: `${formatRand(o.headlineUnitMonthly, o.headlineUnitMonthly % 1 ? 2 : 0)}`, unit: ' / unit / month' }
      : o.monthly
        ? { value: formatRand(o.monthly.excl), unit: ' / month' }
        : { value: formatRand(o.upfront.excl), unit: ' once off' };
  return (
    <div className={cn('flex flex-col gap-3 rounded-[var(--radius-card)] bg-surface p-5 shadow-card', o.recommended && 'ring-2 ring-accent')}>
      <div className={cn('text-footnote font-semibold', o.recommended ? 'text-accent' : 'text-label-2')}>
        {o.name}
        {o.recommended ? ' · recommended' : ''}
      </div>
      <div>
        <span className={cn('num font-semibold tracking-tight', big ? 'text-[36px] leading-[42px]' : 'text-title-2')}>{headline.value}</span>
        <span className="text-footnote text-label-2">{headline.unit}</span>
      </div>
      <dl className="space-y-1 text-footnote">
        {o.monthly ? <Line label={`Monthly, ${o.units} units`} value={`${formatRand(o.monthly.excl)} · ${formatRand(o.monthly.incl)} incl. VAT`} /> : null}
        {o.upfront.excl > 0 ? <Line label={o.monthly ? 'Once-off, on delivery' : 'Price'} value={`${formatRand(o.upfront.excl)} · ${formatRand(o.upfront.incl)} incl. VAT`} /> : null}
        {o.platformFeeAnnualPerUnit ? <Line label="Platform access" value={`${formatRand(o.platformFeeAnnualPerUnit)} / unit / year`} /> : null}
        {o.escalationPct ? <Line label="Annual increase" value={`${o.escalationPct}%`} /> : null}
        {o.schedule ? <p className="text-label-2">{o.schedule}</p> : null}
      </dl>
      <div className="mt-auto border-t border-separator pt-2 text-footnote text-label-2">
        Total over {o.termMonths} months: <span className="num text-label">{formatRand(o.totalOverTerm.excl)}</span> excl. VAT
      </div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3">
      <dt className="text-label-2">{label}</dt>
      <dd className="num text-right">{value}</dd>
    </div>
  );
}

function TcoBars({ buy, service }: { buy: number; service: number }) {
  const max = Math.max(buy, service, 1);
  return (
    <div className="mt-3 space-y-2" role="img" aria-label={`Buying costs ${formatRand(buy)}; the service costs ${formatRand(service)} over the same term.`}>
      {(
        [
          ['Buy', buy, 'var(--series-hardware)'],
          ['Service', service, 'var(--series-annuity)'],
        ] as const
      ).map(([label, v, colour]) => (
        <div key={label} className="grid grid-cols-[64px_1fr_auto] items-center gap-3 text-footnote">
          <span className="text-label-2">{label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-surface">
            <span className="block h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: colour }} />
          </span>
          <span className="num">{formatRand(v)}</span>
        </div>
      ))}
    </div>
  );
}
