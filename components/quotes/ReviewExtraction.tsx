'use client';

import { AlertTriangle, CheckCircle2, Info, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { confirmDocument } from '@/app/actions/quotes';
import { FormError } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { cn } from '@/components/ui/cn';
import type { Extraction } from '@/lib/quotes/schema';

const inputCls = 'min-h-11 w-full rounded-[var(--radius-control)] border bg-surface px-3 text-body';
const LOW = 0.7;

function Check({ c }: { c: number }) {
  return c < LOW ? <Badge tone="caution">Check</Badge> : null;
}

function Field({ label, value, onChange, confidence, placeholder }: { label: string; value: string | null; onChange: (v: string | null) => void; confidence?: number; placeholder?: string }) {
  const low = confidence !== undefined && confidence < LOW;
  const id = `f-${label.replace(/\W+/g, '-')}`;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 flex items-center gap-2 px-1 text-footnote font-medium text-label-2">
        {label} {confidence !== undefined ? <Check c={confidence} /> : null}
      </label>
      <input id={id} value={value ?? ''} placeholder={placeholder ?? 'Not in the document'} onChange={(e) => onChange(e.target.value || null)} className={cn(inputCls, low ? 'border-caution' : 'border-separator-strong')} />
    </div>
  );
}

export function ReviewExtraction({
  docId,
  fileName,
  initial,
  findings,
  match,
  customers,
  deals,
  products,
  model,
}: {
  docId: string;
  fileName: string;
  initial: Extraction;
  findings: { level: 'problem' | 'warning'; message: string }[];
  match: { customerId: string | null; customerName: string | null; dealId: string | null; dealLabel: string | null };
  customers: { id: string; name: string }[];
  deals: { id: string; label: string; customerId: string | null }[];
  products: { id: string; name: string }[];
  model: string;
}) {
  const [e, setE] = useState(initial);
  const [customerAction, setCustomerAction] = useState<'existing' | 'new'>(match.customerId ? 'existing' : 'new');
  const [customerId, setCustomerId] = useState<string | null>(match.customerId);
  const matchable = match.dealId && deals.some((d) => d.id === match.dealId) ? match.dealId : null;
  const [dealAction, setDealAction] = useState<'new' | 'update'>(matchable ? 'update' : 'new');
  const [dealId, setDealId] = useState<string | null>(matchable);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (patch: Partial<Extraction>) => setE((x) => ({ ...x, ...patch }));
  const setCust = (patch: Partial<Extraction['customer']>) => setE((x) => ({ ...x, customer: { ...x.customer, ...patch } }));
  const setLine = (i: number, patch: Partial<Extraction['lineItems'][number]>) => setE((x) => ({ ...x, lineItems: x.lineItems.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const customerDeals = deals.filter((d) => d.customerId === customerId);

  const confirm = () =>
    start(async () => {
      setError(null);
      const updating = customerAction === 'existing' && dealAction === 'update' && customerDeals.some((d) => d.id === dealId);
      const r = await confirmDocument(docId, { extraction: e, customerAction, customerId: customerAction === 'existing' ? customerId : null, dealAction: updating ? 'update' : 'new', dealId: updating ? dealId : null });
      if (!r.ok) return setError(r.error);
      router.push(`/deals/${r.data.dealId}`);
    });

  const problems = findings.filter((f) => f.level === 'problem');
  const warnings = findings.filter((f) => f.level === 'warning');

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-8">
        <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center gap-2 text-footnote text-label-2">
            <span className="font-semibold uppercase tracking-[0.04em]">{e.documentType.replace('_', ' ').toLowerCase()}</span>
            <Check c={e.documentTypeConfidence} />
            {e.documentReference ? <span>· {e.documentReference}</span> : null}
            <span>· {fileName}</span>
          </div>
          <label htmlFor="summary" className="sr-only">
            Summary
          </label>
          <textarea id="summary" rows={2} value={e.summary} onChange={(ev) => set({ summary: ev.target.value })} className="mt-2 w-full resize-none bg-transparent text-title-3 font-normal leading-7 focus:outline-none" />
        </section>

        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Customer</h2>
          <div className="space-y-4 rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
            <div className="flex flex-wrap gap-4 text-subhead">
              <label className="flex min-h-11 items-center gap-2">
                <input type="radio" name="cust" checked={customerAction === 'existing'} onChange={() => setCustomerAction('existing')} className="size-5 accent-[var(--accent)]" disabled={!customers.length} />
                Existing customer
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input type="radio" name="cust" checked={customerAction === 'new'} onChange={() => setCustomerAction('new')} className="size-5 accent-[var(--accent)]" />
                New customer
              </label>
            </div>
            {customerAction === 'existing' ? (
              <div>
                <label htmlFor="customerId" className="mb-1 block px-1 text-footnote font-medium text-label-2">
                  Customer {match.customerName ? <span className="text-positive">· matched “{match.customerName}”</span> : null}
                </label>
                <select id="customerId" value={customerId ?? ''} onChange={(ev) => setCustomerId(ev.target.value || null)} className={cn(inputCls, 'border-separator-strong')}>
                  <option value="">Choose a customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 px-1 text-footnote text-label-2">The document says “{e.customer.name ?? '—'}”. Existing customer details are not changed.</p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Company name" value={e.customer.name} confidence={e.customer.nameConfidence} onChange={(v) => setCust({ name: v })} />
                <Field label="Registration number" value={e.customer.registrationNo} onChange={(v) => setCust({ registrationNo: v })} placeholder="2011/004512/07" />
                <Field label="VAT number" value={e.customer.vatNo} onChange={(v) => setCust({ vatNo: v })} />
                <Field label="Contact person" value={e.customer.contactPerson} onChange={(v) => setCust({ contactPerson: v })} />
                <Field label="Email" value={e.customer.email} onChange={(v) => setCust({ email: v })} />
                <Field label="Address" value={e.customer.address} onChange={(v) => setCust({ address: v })} />
              </div>
            )}
          </div>
        </section>

        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Products and prices {e.pricesIncludeVat ? '(as written, incl. VAT — converted on save)' : '(excl. VAT)'}</h2>
          <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {e.lineItems.map((l, i) => (
              <div key={i} className="space-y-3 px-4 py-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-footnote text-label-2">From the document: “{l.description}”</div>
                    <label htmlFor={`prod-${i}`} className="sr-only">
                      Catalogue product
                    </label>
                    <select id={`prod-${i}`} value={l.productId ?? ''} onChange={(ev) => setLine(i, { productId: ev.target.value || null, matchConfidence: 1 })} className={cn(inputCls, 'mt-1', !l.productId || l.matchConfidence < LOW ? 'border-caution' : 'border-separator-strong')}>
                      <option value="">Not in the catalogue (cost R 0 — fix before relying on margins)</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="button" aria-label={`Remove ${l.description}`} onClick={() => set({ lineItems: e.lineItems.filter((_, j) => j !== i) })} className="mt-5 flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <NumberField label="Quantity" integer value={l.quantity} onChange={(quantity) => setLine(i, { quantity })} />
                  <NumberField label="Unit price" prefix="R" value={l.unitPrice ?? 0} onChange={(v) => setLine(i, { unitPrice: v || null })} />
                  <NumberField label="Monthly fee" prefix="R" value={l.monthlyFee ?? 0} onChange={(v) => setLine(i, { monthlyFee: v || null })} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Terms</h2>
          <div className="grid gap-4 rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:grid-cols-3">
            <div>
              <label htmlFor="structure" className="mb-1 flex items-center gap-2 px-1 text-footnote font-medium text-label-2">
                Structure <Check c={e.structureConfidence} />
              </label>
              <select id="structure" value={e.structure} onChange={(ev) => set({ structure: ev.target.value as Extraction['structure'], structureConfidence: 1 })} className={cn(inputCls, e.structureConfidence < LOW ? 'border-caution' : 'border-separator-strong')}>
                <option value="SALE">Sale</option>
                <option value="RENTAL">Rental / service</option>
                <option value="INSTALMENT">Instalment sale</option>
                <option value="HYBRID">Hybrid</option>
                <option value="PILOT">Pilot</option>
                <option value="UNKNOWN">Not clear</option>
              </select>
            </div>
            <NumberField label="Term (months)" integer min={0} max={120} value={e.termMonths ?? 0} onChange={(v) => set({ termMonths: v || null, termConfidence: 1 })} hint={e.termConfidence < LOW ? 'Check this — not clearly stated' : undefined} />
            <NumberField label="Annual escalation" suffix="%" value={e.escalationPct ?? 0} onChange={(v) => set({ escalationPct: v || null })} />
            <NumberField label="Installation fee" prefix="R" value={e.installationFee ?? 0} onChange={(v) => set({ installationFee: v || null })} />
            <Field label="Start date" value={e.startDate} onChange={(v) => set({ startDate: v })} placeholder="YYYY-MM-DD" />
            <Field label="Valid until" value={e.validUntil} onChange={(v) => set({ validUntil: v })} placeholder="YYYY-MM-DD" />
          </div>
          <div className="flex flex-wrap gap-4 px-4 pt-1 text-subhead">
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={e.slaQuoted} onChange={(ev) => set({ slaQuoted: ev.target.checked })} className="size-5 accent-[var(--accent)]" /> SLA quoted
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={e.personalDataProcessed} onChange={(ev) => set({ personalDataProcessed: ev.target.checked })} className="size-5 accent-[var(--accent)]" /> Personal data processed
            </label>
          </div>
        </section>

        {e.specialConditions.length || e.missingForAgreement.length ? (
          <section className="grid gap-4 sm:grid-cols-2">
            {e.specialConditions.length ? (
              <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
                <h2 className="text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">Special conditions — for legal review</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-subhead">
                  {e.specialConditions.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {e.missingForAgreement.length ? (
              <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
                <h2 className="text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">Still needed for an agreement</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-subhead">
                  {e.missingForAgreement.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>

      <aside className="min-w-0">
        <div className="sticky top-28 space-y-4">
          <div className="space-y-3 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
            <h2 className="text-headline font-semibold">Checks</h2>
            {findings.length === 0 && e.concerns.length === 0 ? (
              <p className="flex items-center gap-2 text-subhead text-positive">
                <CheckCircle2 className="size-4" aria-hidden /> Totals, VAT, prices and dates look right.
              </p>
            ) : null}
            {[...problems, ...warnings].map((f) => (
              <p key={f.message} className={cn('flex gap-2 text-subhead', f.level === 'problem' ? 'text-negative' : 'text-label')}>
                <AlertTriangle className={cn('mt-0.5 size-4 shrink-0', f.level === 'problem' ? 'text-negative' : 'text-caution')} aria-hidden />
                {f.message}
              </p>
            ))}
            {e.concerns.map((c) => (
              <p key={c} className="flex gap-2 text-subhead">
                <Info className="mt-0.5 size-4 shrink-0 text-label-2" aria-hidden />
                {c}
              </p>
            ))}
            <p className="text-caption text-label-2">Read by {model}. Checks on totals, VAT, prices and margins are calculated, not guessed.</p>
          </div>

          <div className="space-y-3 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
            <h2 className="text-headline font-semibold">Add to the pipeline</h2>
            {customerAction === 'existing' && customerDeals.length ? (
              <div className="space-y-2 text-subhead">
                <label className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="deal" checked={dealAction === 'update'} onChange={() => setDealAction('update')} className="size-5 accent-[var(--accent)]" />
                  Update an existing opportunity
                </label>
                {dealAction === 'update' ? (
                  <select aria-label="Opportunity to update" value={dealId ?? ''} onChange={(ev) => setDealId(ev.target.value || null)} className={cn(inputCls, 'border-separator-strong')}>
                    <option value="">Choose</option>
                    {customerDeals.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                ) : null}
                <label className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="deal" checked={dealAction === 'new'} onChange={() => setDealAction('new')} className="size-5 accent-[var(--accent)]" />
                  Create a new opportunity
                </label>
              </div>
            ) : (
              <p className="text-subhead text-label-2">Creates a new opportunity with these details.</p>
            )}
            <FormError>{error}</FormError>
            <Button size="lg" onClick={confirm} loading={pending} disabled={(customerAction === 'existing' && !customerId) || (dealAction === 'update' && customerAction === 'existing' && customerDeals.length > 0 && !dealId)}>
              Confirm and add
            </Button>
            <p className="text-caption text-label-2">The original file and what was read from it are kept with the opportunity.</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
