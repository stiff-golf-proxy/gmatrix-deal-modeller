'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Disclosure } from '@/components/ui/Disclosure';
import { NumberField } from '@/components/ui/NumberField';
import { formatRand } from '@/lib/format';
import { type AdditionalCostDraft, type CatalogueProduct, type ScenarioDraft } from '@/lib/deals/scenario';
import { worksheetIssues } from '@/lib/deals/worksheet';
import { MilestoneEditor, Section, selectCls } from '../worksheet/controls';
import { HardwareSection, PricingBasisSection, RolloutSection, ServicesSection, SizingSection, SubscriptionSection } from '../worksheet/WorksheetInputs';

type Update = (patch: Partial<ScenarioDraft> | ((d: ScenarioDraft) => Partial<ScenarioDraft>)) => void;

/**
 * Everything behind the cockpit's Advanced section: the worksheet (sizing, hardware lines, services,
 * subscription, rollout waves, pricing basis), payment terms, funder details, a custom schedule,
 * additional costs and assumptions. The headline controls (structure, quantity, term, fees, funding,
 * escalation) live on the cockpit itself.
 */
export function AdvancedDetails({ draft: d, update, catalogue, editable, highlight = [] }: { draft: ScenarioDraft; update: Update; catalogue: CatalogueProduct[]; editable: boolean; highlight?: string[] }) {
  const hl = (...areas: string[]) => areas.some((a) => highlight.includes(a));
  const issues = worksheetIssues(d);
  const setCost = (i: number, patch: Partial<AdditionalCostDraft>) => update((s) => ({ additionalCosts: s.additionalCosts.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const units = d.lines.reduce((s, l) => s + l.quantity, 0);
  const monthlyCosts = d.additionalCosts.filter((c) => c.frequency === 'MONTHLY').reduce((s, c) => s + (c.basis === 'PER_UNIT' ? c.amount * units : c.amount), 0);

  return (
    <fieldset disabled={!editable} className="min-w-0 space-y-7">
      <legend className="sr-only">Advanced inputs</legend>


      {issues.length ? (
        <ul className="space-y-1 rounded-[var(--radius-control)] bg-caution-soft px-4 py-2.5 text-footnote">
          {issues.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : null}

      <SizingSection d={d} update={update} flash={hl('sizing')} />
      <HardwareSection d={d} update={update} catalogue={catalogue} editable={editable} flash={hl('lines')} />
      <ServicesSection d={d} update={update} flash={hl('services')} />
      {d.type === 'RENTAL' ? <SubscriptionSection d={d} update={update} flash={hl('subscription')} /> : null}
      <RolloutSection d={d} update={update} flash={hl('rollout')} />
      <PricingBasisSection d={d} update={update} flash={hl('pricing')} />


      <Section flash={hl('more', 'funding', 'custom', 'costs')} title="Terms and costs">
        <Disclosure label="Cost escalation" summary={d.costEscalationPct ? `${d.costEscalationPct}% a year` : 'None'}>
          <NumberField label="Annual increase on recurring costs" suffix="%" max={50} value={d.costEscalationPct} onChange={(costEscalationPct) => update({ costEscalationPct })} hint="What suppliers charge for recurring services. The fee escalation slider is on the cockpit." />
        </Disclosure>

        <Disclosure label="Payment terms" summary={paymentSummary(d)}>
          <div className="space-y-5">
            {d.type === 'SALE' ? (
              <MilestoneEditor
                label="Customer pays hardware and once-off services"
                rows={d.capitalSchedule}
                onChange={(capitalSchedule) => update({ capitalSchedule })}
                emptyText={`All in month ${d.salePaymentMonth} (set under Assumptions). Add milestones to split it — e.g. 50% on order, 50% on delivery.`}
                presets={[
                  { label: '50 / 50', rows: [{ month: 0, pct: 50 }, { month: 2, pct: 50 }] },
                  { label: 'Single payment', rows: [] },
                ]}
              />
            ) : null}
            <MilestoneEditor
              label="We pay suppliers for the hardware"
              rows={d.supplierSchedule}
              onChange={(supplierSchedule) => update({ supplierSchedule })}
              emptyText="All with the order (month 0)."
              presets={[
                { label: '100% with order', rows: [] },
                { label: '30 days', rows: [{ month: 1, pct: 100 }] },
              ]}
            />
          </div>
        </Disclosure>

        {d.type !== 'SALE' ? (
          <Disclosure label="Funder terms" summary={d.fundingType === 'FUNDER' ? `${d.funder.depositPct}% deposit · ${d.funder.balloonPct}% balloon` : 'Own cash'}>
            {d.fundingType === 'FUNDER' ? (
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Deposit to funder" suffix="%" max={100} value={d.funder.depositPct} onChange={(v) => update((s) => ({ funder: { ...s.funder, depositPct: v } }))} />
                <NumberField label="Balloon" suffix="%" max={100} value={d.funder.balloonPct} onChange={(v) => update((s) => ({ funder: { ...s.funder, balloonPct: v } }))} />
                <NumberField label="Upfront funder fee" prefix="R" value={d.funder.upfrontFee} onChange={(v) => update((s) => ({ funder: { ...s.funder, upfrontFee: v } }))} className="col-span-2" />
              </div>
            ) : (
              <p className="text-footnote text-label-2">Choose Funder under Funding to set the deposit, balloon and fee.</p>
            )}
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

function paymentSummary(d: ScenarioDraft): string {
  const fmt = (rows: { month: number; pct: number }[]) => rows.map((r) => `${r.pct}%${r.month ? ` m${r.month}` : ' on order'}`).join(', ');
  const customer = d.type === 'SALE' && d.capitalSchedule.length ? fmt(d.capitalSchedule) : null;
  const supplier = d.supplierSchedule.length ? `suppliers ${fmt(d.supplierSchedule)}` : null;
  return [customer, supplier].filter(Boolean).join(' · ') || 'Standard';
}
