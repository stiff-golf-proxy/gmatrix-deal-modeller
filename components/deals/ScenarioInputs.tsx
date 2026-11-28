'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Disclosure } from '@/components/ui/Disclosure';
import { NumberField } from '@/components/ui/NumberField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Stepper } from '@/components/ui/Stepper';
import { cn } from '@/components/ui/cn';
import { formatRand } from '@/lib/format';
import { fillMissingPrices, lineFromProduct, type AdditionalCostDraft, type CatalogueProduct, type LineDraft, type ScenarioDraft } from '@/lib/deals/scenario';

type Update = (patch: Partial<ScenarioDraft> | ((d: ScenarioDraft) => Partial<ScenarioDraft>)) => void;

const TERMS = [12, 24, 36] as const;

const selectCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-subhead text-label disabled:opacity-60';

function Section({ title, footer, children, flash }: { title: string; footer?: string; children: React.ReactNode; flash?: boolean }) {
  return (
    <section className="space-y-1.5">
      <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">{title}</h2>
      {/* flash: the advisor just changed something here (brief §11.2) */}
      <div className={cn('overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card ring-2 ring-transparent transition-[box-shadow,--tw-ring-color] duration-700 [&>*+*]:border-t [&>*+*]:border-separator', flash && 'ring-accent')}>{children}</div>
      {footer ? <p className="px-4 text-footnote text-label-2">{footer}</p> : null}
    </section>
  );
}

export function ScenarioInputs({ draft: d, update, catalogue, editable, highlight = [] }: { draft: ScenarioDraft; update: Update; catalogue: CatalogueProduct[]; editable: boolean; highlight?: string[] }) {
  const hl = (...areas: string[]) => areas.some((a) => highlight.includes(a));
  const setLine = (i: number, patch: Partial<LineDraft>) => update((s) => ({ lines: s.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const removeLine = (i: number) => update((s) => ({ lines: s.lines.filter((_, j) => j !== i) }));
  const addLine = (productId: string) => {
    const p = catalogue.find((x) => x.id === productId);
    if (p) update((s) => ({ lines: [...s.lines, lineFromProduct(p, 1, s.type)] }));
  };
  const setCost = (i: number, patch: Partial<AdditionalCostDraft>) => update((s) => ({ additionalCosts: s.additionalCosts.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const units = d.lines.reduce((s, l) => s + l.quantity, 0);
  const svc = d.saleServiceFees; // reseller sale: monthly service fee per line
  const isCustomTerm = !(TERMS as readonly number[]).includes(d.termMonths);
  const monthlyCosts = d.additionalCosts.filter((c) => c.frequency === 'MONTHLY').reduce((s, c) => s + (c.basis === 'PER_UNIT' ? c.amount * units : c.amount), 0);

  return (
    <fieldset disabled={!editable} className="min-w-0 space-y-7">
      <legend className="sr-only">Scenario inputs</legend>

      <SegmentedControl
        label="Structure"
        value={d.type}
        onChange={(type) => update({ type, escalationPct: type === 'SALE' ? 0 : d.escalationPct, lines: fillMissingPrices(d.lines, type, catalogue) })}
        segments={[
          { value: 'SALE', label: 'Sale' },
          { value: 'RENTAL', label: 'Rental' },
          { value: 'CUSTOM', label: 'Custom' },
        ]}
        className={cn('w-full ring-2 ring-transparent transition-[box-shadow,--tw-ring-color] duration-700 sm:w-auto', hl('type') && 'ring-accent')}
      />

      <Section flash={hl('lines')} title="Products" footer={d.type === 'SALE' ? (svc ? 'Price is per unit, once off. The reseller also pays the service fee per unit every month.' : 'Price is per unit, once off.') : d.type === 'RENTAL' ? 'Monthly fee is per unit and includes the platform, support and device replacement.' : 'Price is paid on the schedule below; the monthly fee is the ongoing service.'}>
        {d.lines.map((l, i) => {
          const cat = catalogue.find((p) => p.id === l.productId);
          const costChanged = cat && Math.abs(cat.unitCost - l.unitCost) > 0.004;
          return (
            <div key={i} className="space-y-3 px-4 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1 basis-48">
                  <div className="truncate text-body font-medium">{l.description}</div>
                  <div className="text-footnote text-label-2">
                    {cat?.sku ?? 'Custom line'} · {formatRand(l.quantity * (d.type === 'SALE' ? l.unitSalePrice : l.monthlyFee))}
                    {d.type === 'SALE' ? (svc && l.monthlyFee ? ` + ${formatRand(l.quantity * l.monthlyFee)} / month` : '') : ' / month'}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Stepper label={`Quantity of ${l.description}`} value={l.quantity} onChange={(quantity) => setLine(i, { quantity })} />
                  <button type="button" onClick={() => removeLine(i)} aria-label={`Remove ${l.description}`} className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </div>
              <div className={cn('grid gap-3', d.type === 'CUSTOM' || (d.type === 'SALE' && svc) ? 'grid-cols-3' : 'grid-cols-2')}>
                <NumberField
                  label="Unit cost"
                  prefix="R"
                  value={l.unitCost}
                  onChange={(unitCost) => setLine(i, { unitCost })}
                  hint={costChanged ? `Catalogue ${formatRand(cat.unitCost)}` : undefined}
                />
                {d.type !== 'RENTAL' ? <NumberField label={d.type === 'SALE' ? 'Sale price' : 'Hardware price'} prefix="R" value={l.unitSalePrice} onChange={(unitSalePrice) => setLine(i, { unitSalePrice })} /> : null}
                {d.type !== 'SALE' || svc ? <NumberField label={d.type === 'RENTAL' ? 'Monthly fee' : 'Service fee / month'} prefix="R" value={l.monthlyFee} onChange={(monthlyFee) => setLine(i, { monthlyFee })} /> : null}
              </div>
            </div>
          );
        })}
        {editable ? (
          <div className="flex items-center gap-2 px-4 py-2">
            <Plus className="size-4 shrink-0 text-accent" aria-hidden />
            <label className="sr-only" htmlFor="add-product">
              Add product
            </label>
            <select
              id="add-product"
              value=""
              onChange={(e) => {
                addLine(e.target.value);
                e.target.value = '';
              }}
              className="min-h-11 flex-1 bg-transparent text-body text-accent focus:outline-none"
            >
              <option value="">Add product</option>
              {catalogue.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </Section>

      <Section flash={hl('deal')} title="Deal">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <span className="text-body">Term</span>
          <div className="flex items-center gap-2">
            <SegmentedControl
              label="Term"
              value={isCustomTerm ? 'custom' : String(d.termMonths)}
              onChange={(v) => (v === 'custom' ? update({ termMonths: isCustomTerm ? d.termMonths : 48 }) : update({ termMonths: Number(v) }))}
              segments={[...TERMS.map((t) => ({ value: String(t), label: String(t) })), { value: 'custom', label: 'Other' }]}
            />
            {isCustomTerm ? <NumberField label="Term in months" hideLabel integer min={1} max={120} suffix="mo" value={d.termMonths} onChange={(termMonths) => update({ termMonths })} className="w-28" /> : null}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 px-4 py-3 sm:grid-cols-2">
          <NumberField label="Installation fee (once off)" prefix="R" value={d.installationFee} onChange={(installationFee) => update({ installationFee })} />
          {d.type === 'SALE' ? <NumberField label="Platform fee per unit / year" prefix="R" value={d.platformFeeAnnual} onChange={(platformFeeAnnual) => update({ platformFeeAnnual })} /> : null}
        </div>
      </Section>

      <Section flash={hl('more', 'funding', 'custom', 'costs')} title="More">
        <Disclosure label="Escalation" summary={d.escalationPct ? `${d.escalationPct}% a year` : 'None'}>
          <NumberField label="Annual increase on monthly fees" suffix="%" max={50} value={d.escalationPct} onChange={(escalationPct) => update({ escalationPct })} hint="Applied every 12 months from the start of the contract." className="max-w-56" />
        </Disclosure>

        {d.type !== 'SALE' ? (
          <Disclosure label="Hardware funding" summary={d.fundingType === 'FUNDER' ? `Funder · ${d.funder.annualRatePct}% · ${d.funder.termMonths}m` : 'Own cash'}>
            <div className="space-y-4">
              <SegmentedControl
                label="Who pays for the devices"
                value={d.fundingType}
                onChange={(fundingType) => update({ fundingType })}
                segments={[
                  { value: 'OWN_CASH', label: 'Own cash' },
                  { value: 'FUNDER', label: 'Funder' },
                ]}
              />
              {d.fundingType === 'FUNDER' ? (
                <div className="grid grid-cols-2 gap-3">
                  <NumberField label="Funded share of cost" suffix="%" max={100} value={d.funder.fundedPct} onChange={(v) => update((s) => ({ funder: { ...s.funder, fundedPct: v } }))} />
                  <NumberField label="Deposit to funder" suffix="%" max={100} value={d.funder.depositPct} onChange={(v) => update((s) => ({ funder: { ...s.funder, depositPct: v } }))} />
                  <NumberField label="Interest rate (annual)" suffix="%" max={100} value={d.funder.annualRatePct} onChange={(v) => update((s) => ({ funder: { ...s.funder, annualRatePct: v } }))} />
                  <NumberField label="Funding term" suffix="mo" integer min={1} max={120} value={d.funder.termMonths} onChange={(v) => update((s) => ({ funder: { ...s.funder, termMonths: v } }))} />
                  <NumberField label="Balloon" suffix="%" max={100} value={d.funder.balloonPct} onChange={(v) => update((s) => ({ funder: { ...s.funder, balloonPct: v } }))} />
                  <NumberField label="Upfront funder fee" prefix="R" value={d.funder.upfrontFee} onChange={(v) => update((s) => ({ funder: { ...s.funder, upfrontFee: v } }))} />
                </div>
              ) : (
                <p className="text-footnote text-label-2">G Matrix pays for the devices upfront. Switch to Funder to compare cash need and margin.</p>
              )}
            </div>
          </Disclosure>
        ) : null}

        {d.type === 'CUSTOM' ? (
          <Disclosure label="Payment schedule" summary={`${d.custom.depositPct}% deposit · ${d.custom.instalments} × every ${d.custom.frequencyMonths}m`} defaultOpen>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label="Deposit" suffix="%" max={100} value={d.custom.depositPct} onChange={(v) => update((s) => ({ custom: { ...s.custom, depositPct: v } }))} hint="100% = upfront hardware charge" />
              <NumberField label="Instalments" integer max={120} value={d.custom.instalments} onChange={(v) => update((s) => ({ custom: { ...s.custom, instalments: v } }))} />
              <div className="min-w-0">
                <label htmlFor="freq" className="mb-1 block px-1 text-footnote font-medium text-label-2">
                  Every
                </label>
                <select id="freq" className={selectCls} value={d.custom.frequencyMonths} onChange={(e) => update((s) => ({ custom: { ...s.custom, frequencyMonths: Number(e.target.value) } }))}>
                  <option value={1}>Month</option>
                  <option value={3}>Quarter</option>
                  <option value={6}>6 months</option>
                  <option value={12}>Year</option>
                </select>
              </div>
              <NumberField label="Interest on balance" suffix="%" max={100} value={d.custom.annualRatePct} onChange={(v) => update((s) => ({ custom: { ...s.custom, annualRatePct: v } }))} />
              <NumberField label="Deferred start" suffix="mo" integer max={24} value={d.custom.deferredStartMonths} onChange={(v) => update((s) => ({ custom: { ...s.custom, deferredStartMonths: v } }))} hint="Payments and service begin later" />
            </div>
          </Disclosure>
        ) : null}

        <Disclosure label="Additional costs" summary={d.additionalCosts.length ? `${d.additionalCosts.length} · ${formatRand(monthlyCosts)} / month` : 'None'}>
          <div className="space-y-4">
            {d.additionalCosts.map((c, i) => (
              <div key={i} className="space-y-2 rounded-[var(--radius-control)] bg-surface-2 p-3">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`cost-label-${i}`} className="mb-1 block px-1 text-footnote font-medium text-label-2">
                      Label
                    </label>
                    <input id={`cost-label-${i}`} value={c.label} onChange={(e) => setCost(i, { label: e.target.value })} className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body" />
                  </div>
                  <NumberField label="Amount" prefix="R" value={c.amount} onChange={(amount) => setCost(i, { amount })} className="w-32" />
                  <button type="button" onClick={() => update((s) => ({ additionalCosts: s.additionalCosts.filter((_, j) => j !== i) }))} aria-label={`Remove ${c.label}`} className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select aria-label="How often" className={selectCls} value={c.frequency} onChange={(e) => setCost(i, { frequency: e.target.value as AdditionalCostDraft['frequency'] })}>
                    <option value="ONCE_OFF">Once off</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="ANNUAL">Yearly</option>
                  </select>
                  <select aria-label="Per unit or per deal" className={selectCls} value={c.basis} onChange={(e) => setCost(i, { basis: e.target.value as AdditionalCostDraft['basis'] })}>
                    <option value="PER_UNIT">Per unit</option>
                    <option value="PER_DEAL">Per deal</option>
                  </select>
                  <select aria-label="Hardware or annuity" className={selectCls} value={c.classification} onChange={(e) => setCost(i, { classification: e.target.value as AdditionalCostDraft['classification'] })}>
                    <option value="ANNUITY">Annuity</option>
                    <option value="HARDWARE">Hardware</option>
                  </select>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => update((s) => ({ additionalCosts: [...s.additionalCosts, { label: 'New cost', amount: 0, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' }] }))}
              className="flex min-h-11 items-center gap-2 text-body text-accent"
            >
              <Plus className="size-4" aria-hidden /> Add cost
            </button>
          </div>
        </Disclosure>

        <Disclosure label="Assumptions" summary={`${d.discountRatePct}% discount rate`}>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Discount rate (for NPV)" suffix="%" max={100} value={d.discountRatePct} onChange={(discountRatePct) => update({ discountRatePct })} />
            <div className="min-w-0">
              <label htmlFor="billing" className="mb-1 block px-1 text-footnote font-medium text-label-2">
                Monthly fees paid
              </label>
              <select id="billing" className={selectCls} value={d.billingTiming} onChange={(e) => update({ billingTiming: e.target.value as ScenarioDraft['billingTiming'] })}>
                <option value="ARREARS">End of month</option>
                <option value="ADVANCE">Start of month</option>
              </select>
            </div>
            {d.type === 'SALE' ? <NumberField label="Customer pays hardware in month" integer max={12} value={d.salePaymentMonth} onChange={(salePaymentMonth) => update({ salePaymentMonth })} hint="0 = on delivery, 1 = 30-day terms" /> : null}
          </div>
        </Disclosure>
      </Section>
    </fieldset>
  );
}
