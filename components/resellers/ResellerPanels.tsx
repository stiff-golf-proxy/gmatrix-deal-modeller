'use client';

import { Download, FileSignature, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, useTransition } from 'react';
import { addResellerNote, deleteContact, deleteResellerDocument, saveContact, savePriceList, saveReseller, sendResellerAgreement, simulateResellerAgreementEvent, uploadResellerDocument } from '@/app/actions/resellers';
import { FormError } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { COUNTRY_OPTIONS } from '@/lib/geo/countries';
import { formatRand } from '@/lib/format';
import { DOC_TYPE_LABEL, NOTE_KIND_LABEL, STATUS_LABEL } from './labels';
import type { ContactData, PriceListData, ProfileProps, ResellerData } from './types';

const inputCls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body text-label disabled:opacity-60';
const dateLabel = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');

function Field({ label, children, hint, className }: { label: string; children: (id: string) => React.ReactNode; hint?: string; className?: string }) {
  const id = `f-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block px-1 text-footnote font-medium text-label-2">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="px-1 text-footnote text-label-2">{hint}</p> : null}
    </div>
  );
}

function Card({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-headline font-semibold">{title}</h2>
          {subtitle ? <p className="text-footnote text-label-2">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      setMessage(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      setMessage(r.message ?? null);
      after?.();
      router.refresh();
    });
  return { pending, error, message, run };
}

// ───────────── Details & commercial terms ─────────────

export function DetailsPanel({ reseller, editable, canAssign, users, contacts }: ProfileProps) {
  const [v, setV] = useState<ResellerData>(reseller);
  const set = <K extends keyof ResellerData>(k: K, val: ResellerData[K]) => setV((x) => ({ ...x, [k]: val }));
  const a = useAction();
  const [saved, setSaved] = useState(false);
  const text = (k: keyof ResellerData, label: string, opts: { className?: string; placeholder?: string; type?: string } = {}) => (
    <Field label={label} className={opts.className}>
      {(id) => <input id={id} type={opts.type ?? 'text'} value={(v[k] as string | null) ?? ''} placeholder={opts.placeholder} onChange={(e) => set(k, (e.target.value || null) as never)} disabled={!editable} className={inputCls} />}
    </Field>
  );
  const nullableNum = (k: 'creditLimit' | 'annuityTargetMrr' | 'volumeTargetUnits' | 'creditTermsDays', label: string, opts: { prefix?: string; suffix?: string; integer?: boolean; hint?: string }) => <NumberField label={label} value={v[k] ?? 0} onChange={(n) => set(k, n || null)} disabled={!editable} decimals={opts.integer ? 0 : 2} {...opts} />;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          a.run(
            () => saveReseller(reseller.id, { ...v, registeredName: v.registeredName, accountManagerId: v.accountManagerId }),
            () => setSaved(true),
          );
        }}
      >
        <Card title="Company" subtitle="Used on the reseller agreement and on deals where the reseller is the customer.">
          <div className="grid gap-4 sm:grid-cols-2">
            {text('registeredName', 'Registered name', { className: 'sm:col-span-2' })}
            {text('tradingName', 'Trading name')}
            {text('region', 'Region')}
            {text('registrationNo', 'Registration no.')}
            {text('vatNo', 'VAT no.')}
            <Field label="B-BBEE level">
              {(id) => (
                <select id={id} value={v.bbbeeLevel ?? ''} onChange={(e) => set('bbbeeLevel', e.target.value ? Number(e.target.value) : null)} disabled={!editable} className={inputCls}>
                  <option value="">Not recorded</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      Level {n}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {text('bbbeeExpiry', 'B-BBEE certificate expiry', { type: 'date' })}
            {text('physicalAddress', 'Physical address', { className: 'sm:col-span-2' })}
            {text('postalAddress', 'Postal address', { className: 'sm:col-span-2' })}
          </div>
        </Card>
        <Card title="Location" subtitle="Places the reseller on the Strategy network map. Leave the coordinates blank to pin it at the centre of its country.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Country">
              {(id) => (
                <select id={id} value={v.country ?? ''} onChange={(e) => set('country', e.target.value || null)} disabled={!editable} className={inputCls}>
                  <option value="">Not set</option>
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {text('city', 'City or town')}
            {text('website', 'Website', { className: 'sm:col-span-2' })}
            <CoordField label="Latitude" hint="e.g. 27.99 (south is negative)" value={v.latitude} min={-90} max={90} onChange={(n) => set('latitude', n)} disabled={!editable} />
            <CoordField label="Longitude" hint="e.g. −81.76 (west is negative)" value={v.longitude} min={-180} max={180} onChange={(n) => set('longitude', n)} disabled={!editable} />
          </div>
        </Card>
        <Card title="Commercial terms" subtitle="Targets drive the performance flags. Agreement dates drive the renewal reminder 90 days before the end.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status">
              {(id) => (
                <select id={id} value={v.status} onChange={(e) => set('status', e.target.value as ResellerData['status'])} disabled={!editable} className={inputCls}>
                  {Object.entries(STATUS_LABEL).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Account manager" hint={canAssign ? undefined : 'Admin or Management assign account managers.'}>
              {(id) => (
                <select id={id} value={v.accountManagerId ?? ''} onChange={(e) => set('accountManagerId', e.target.value || null)} disabled={!editable || !canAssign} className={inputCls}>
                  <option value="">Nobody</option>
                  {(canAssign ? users : v.accountManagerId ? [{ id: v.accountManagerId, name: v.accountManager ?? '' }] : []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {text('territory', 'Territory', { placeholder: 'e.g. Gauteng and North West' })}
            <label className="flex min-h-11 items-center gap-3 self-end px-1">
              <input type="checkbox" checked={v.exclusivity} onChange={(e) => set('exclusivity', e.target.checked)} disabled={!editable} className="size-5 accent-[var(--accent)]" />
              <span className="text-body">Exclusive in this territory</span>
            </label>
            {nullableNum('volumeTargetUnits', 'Volume target (units a year)', { integer: true, hint: '0 = no target' })}
            {nullableNum('annuityTargetMrr', 'Annuity target (MRR in force)', { prefix: 'R', hint: '0 = no target' })}
            {nullableNum('creditTermsDays', 'Credit terms', { suffix: 'days', integer: true })}
            {nullableNum('creditLimit', 'Credit limit', { prefix: 'R' })}
            {text('agreementStart', 'Agreement start', { type: 'date' })}
            {text('agreementEnd', 'Agreement end', { type: 'date' })}
            {text('renewalDate', 'Renewal date', { type: 'date' })}
          </div>
        </Card>
        {editable ? (
          <div className="flex items-center justify-end gap-3">
            {saved && !a.pending ? <span role="status" className="text-footnote text-positive">Saved</span> : null}
            <FormError>{a.error}</FormError>
            <Button type="submit" loading={a.pending}>
              Save details
            </Button>
          </div>
        ) : null}
      </form>
      <Contacts resellerId={reseller.id} contacts={contacts} editable={editable} />
    </div>
  );
}

function Contacts({ resellerId, contacts, editable }: { resellerId: string; contacts: ContactData[]; editable: boolean }) {
  const [editing, setEditing] = useState<ContactData | 'new' | null>(null);
  const a = useAction();
  return (
    <div>
      <Card
        title="Directors and key contacts"
        subtitle="A director is used as the signatory on the reseller agreement."
        action={
          editable ? (
            <Button variant="secondary" onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden /> Add
            </Button>
          ) : undefined
        }
      >
        {contacts.length === 0 ? <p className="text-subhead text-label-2">No contacts yet.</p> : null}
        <ul className="divide-y divide-separator">
          {contacts.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="font-medium">
                  {c.name} {c.isDirector ? <Badge>Director</Badge> : null}
                </div>
                <div className="text-footnote text-label-2">{[c.role, c.email, c.phone].filter(Boolean).join(' · ') || 'No details'}</div>
              </div>
              {editable ? (
                <div className="flex shrink-0">
                  <button type="button" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)} className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button type="button" aria-label={`Remove ${c.name}`} onClick={() => a.run(() => deleteContact(resellerId, c.id))} className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <FormError>{a.error}</FormError>
      </Card>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add contact' : 'Edit contact'}>
        {editing ? <ContactForm resellerId={resellerId} contact={editing === 'new' ? null : editing} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </div>
  );
}

function ContactForm({ resellerId, contact, onDone }: { resellerId: string; contact: ContactData | null; onDone: () => void }) {
  const [c, setC] = useState({ name: contact?.name ?? '', role: contact?.role ?? '', email: contact?.email ?? '', phone: contact?.phone ?? '', isDirector: contact?.isDirector ?? false });
  const a = useAction();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        a.run(() => saveContact(resellerId, contact?.id ?? null, { ...c, role: c.role || null, email: c.email || null, phone: c.phone || null }), onDone);
      }}
    >
      {(['name', 'role', 'email', 'phone'] as const).map((k) => (
        <Field key={k} label={{ name: 'Name', role: 'Role', email: 'Email', phone: 'Phone' }[k]}>
          {(id) => <input id={id} type={k === 'email' ? 'email' : k === 'phone' ? 'tel' : 'text'} value={c[k]} onChange={(e) => setC((x) => ({ ...x, [k]: e.target.value }))} className={inputCls} />}
        </Field>
      ))}
      <label className="flex min-h-11 items-center gap-3 px-1">
        <input type="checkbox" checked={c.isDirector} onChange={(e) => setC((x) => ({ ...x, isDirector: e.target.checked }))} className="size-5 accent-[var(--accent)]" />
        <span>Director (can sign agreements)</span>
      </label>
      <FormError>{a.error}</FormError>
      <Button type="submit" size="lg" loading={a.pending}>
        Save contact
      </Button>
    </form>
  );
}

// ───────────── Price list ─────────────

type ItemDraft = { wholesalePrice: number | null; monthlyServiceFee: number | null; monthlyRentalFee: number | null };

export function PricesPanel({ reseller, priceLists, products, editable }: ProfileProps) {
  const inForce = priceLists.find((p) => p.inForce) ?? null;
  const [selected, setSelected] = useState<string | 'new'>(inForce?.id ?? priceLists[0]?.id ?? 'new');
  const list = priceLists.find((p) => p.id === selected) ?? null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="pl-pick" className="text-footnote font-medium text-label-2">
          Price list
        </label>
        <select id="pl-pick" value={selected} onChange={(e) => setSelected(e.target.value)} className="min-h-11 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead">
          {priceLists.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · from {dateLabel(p.effectiveFrom)}
              {p.inForce ? ' (in force)' : ''}
            </option>
          ))}
          {editable ? <option value="new">New price list…</option> : null}
        </select>
        {!inForce ? <Badge tone="caution">No price list in force — deals use list prices</Badge> : null}
      </div>
      <PriceListEditor key={selected} resellerId={reseller.id} list={selected === 'new' ? null : list} products={products} editable={editable} onCreated={setSelected} copyFrom={inForce} />
    </div>
  );
}

function PriceListEditor({ resellerId, list, products, editable, onCreated, copyFrom }: { resellerId: string; list: PriceListData | null; products: ProfileProps['products']; editable: boolean; onCreated: (id: string) => void; copyFrom: PriceListData | null }) {
  const src = list ?? copyFrom;
  const [name, setName] = useState(list?.name ?? `${new Date().getFullYear()} price list`);
  const [from, setFrom] = useState(list?.effectiveFrom ?? new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState(list?.effectiveTo ?? '');
  const [disc, setDisc] = useState<number | null>(src?.hardwareDiscountPct ?? null);
  const [items, setItems] = useState<Record<string, ItemDraft>>(() => Object.fromEntries((src?.items ?? []).map((i) => [i.productId, { wholesalePrice: i.wholesalePrice, monthlyServiceFee: i.monthlyServiceFee, monthlyRentalFee: i.monthlyRentalFee }])));
  const a = useAction();
  const shown = useMemo(() => products.filter((p) => p.active || items[p.id]), [products, items]);
  const setItem = (id: string, k: keyof ItemDraft, n: number | null) => setItems((x) => ({ ...x, [id]: { ...{ wholesalePrice: null, monthlyServiceFee: null, monthlyRentalFee: null }, ...x[id], [k]: n } }));
  const effective = (p: (typeof products)[number]) => ({
    hw: items[p.id]?.wholesalePrice ?? p.listPrice * (1 - (disc ?? 0) / 100),
    svc: items[p.id]?.monthlyServiceFee ?? p.listPlatformAnnual / 12,
    rent: items[p.id]?.monthlyRentalFee ?? p.listMonthly,
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        a.run(async () => {
          const r = await savePriceList(resellerId, list?.id ?? null, { name, effectiveFrom: from, effectiveTo: to || null, hardwareDiscountPct: disc, items: Object.entries(items).map(([productId, i]) => ({ productId, ...i })) });
          if (r.ok && !list) onCreated(r.data.id);
          return r.ok ? { ok: true, message: 'Price list saved.' } : r;
        });
      }}
    >
      <Card title={list ? list.name : 'New price list'} subtitle="Pre-fills new lines on this reseller’s deals. Deals keep the prices they were modelled with, so changing a list never changes an existing deal.">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Name" className="sm:col-span-2">
            {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} disabled={!editable} className={inputCls} />}
          </Field>
          <Field label="Applies from">{(id) => <input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} disabled={!editable} className={inputCls} />}</Field>
          <Field label="Until (optional)">{(id) => <input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} disabled={!editable} className={inputCls} />}</Field>
          <NumberField label="Hardware discount off list" suffix="%" max={100} value={disc ?? 0} onChange={(n) => setDisc(n || null)} disabled={!editable} hint="Used where a product has no wholesale price. Never applied to monthly fees." className="sm:col-span-2" />
        </div>
      </Card>
      <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card">
        <table className="w-full min-w-[820px] text-subhead">
          <caption className="sr-only">Reseller prices by product</caption>
          <thead className="border-b border-separator text-footnote text-label-2">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-left font-medium">Product</th>
              <th scope="col" className="px-2 py-2.5 text-left font-medium">Wholesale hardware price</th>
              <th scope="col" className="px-2 py-2.5 text-left font-medium">Service fee / month (sale)</th>
              <th scope="col" className="px-2 py-2.5 text-left font-medium">Rental rate / month</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {shown.map((p) => {
              const e = effective(p);
              return (
                <tr key={p.id} className="align-top">
                  <th scope="row" className="min-w-48 px-4 py-3 text-left font-medium">
                    {p.name}
                    <span className="block text-caption font-normal text-label-2">
                      {p.sku} · list {formatRand(p.listPrice)} · {formatRand(p.listMonthly)}/mo
                    </span>
                  </th>
                  {(['wholesalePrice', 'monthlyServiceFee', 'monthlyRentalFee'] as const).map((k) => (
                    <td key={k} className="px-2 py-2">
                      <NullableRand label={`${p.name} ${k === 'wholesalePrice' ? 'wholesale price' : k === 'monthlyServiceFee' ? 'service fee' : 'rental rate'}`} value={items[p.id]?.[k] ?? null} onChange={(n) => setItem(p.id, k, n)} disabled={!editable} placeholder={`${formatRand(k === 'wholesalePrice' ? e.hw : k === 'monthlyServiceFee' ? e.svc : e.rent, k === 'wholesalePrice' ? 0 : 2)}`} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-1 text-footnote text-label-2">Leave a price blank to use the figure shown in grey: hardware at list less the discount, service fee at the list platform fee ÷ 12, rental at the list monthly fee.</p>
      {editable ? (
        <div className="flex items-center justify-end gap-3">
          {a.message ? <span role="status" className="text-footnote text-positive">{a.message}</span> : null}
          <FormError>{a.error}</FormError>
          <Button type="submit" loading={a.pending}>
            Save price list
          </Button>
        </div>
      ) : null}
    </form>
  );
}

// ───────────── Agreements & documents ─────────────

const DOC_STATUS_TONE: Record<string, 'positive' | 'caution' | 'negative' | 'neutral'> = { signed: 'positive', sent: 'caution', viewed: 'caution', generated: 'neutral', draft: 'neutral', expired: 'negative' };

export function DocumentsPanel({ reseller, documents, agreement, canSendToDraftSmith, mockDraftSmith, editable }: ProfileProps) {
  const a = useAction();
  const up = useAction();
  const formRef = useRef<HTMLFormElement>(null);
  const missing = agreement.fields.filter((f) => f.missing);
  const contracts = documents.filter((d) => d.fromDraftSmith);
  const open = contracts.some((d) => d.status && !['signed', 'expired'].includes(d.status));
  const renewal = reseller.agreementState === 'renewal_due' || reseller.agreementState === 'expired';
  const uploads = documents.filter((d) => !d.fromDraftSmith);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Reseller agreement" subtitle={agreement.templateName ? `Generated in DraftSmith from “${agreement.templateName}”, filled from this profile.` : 'No Reseller Supply Agreement template is active. Sync templates in Settings → Agreements.'}>
        {renewal ? (
          <p className="mb-4 rounded-[var(--radius-control)] bg-caution-soft px-4 py-2.5 text-subhead">
            The agreement {reseller.agreementState === 'expired' ? 'ended' : 'ends'} on {dateLabel(reseller.agreementEnd)}. Generate a renewal from the current terms — update the agreement dates under Details first.
          </p>
        ) : null}
        {contracts.length ? (
          <ul className="mb-4 divide-y divide-separator">
            {contracts.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{d.fileName}</span>
                  <span className="text-footnote text-label-2">Generated {dateLabel(d.createdAt)}{d.expiresAt ? ` · ends ${dateLabel(d.expiresAt)}` : ''}</span>
                </span>
                <Badge tone={DOC_STATUS_TONE[d.status ?? ''] ?? 'neutral'}>{d.status ? d.status[0]!.toUpperCase() + d.status.slice(1) : 'Unknown'}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {agreement.templateName ? (
          <>
            {missing.length ? (
              <p className="mb-3 text-subhead">
                Needed before it can be generated: <span className="font-medium">{missing.map((f) => f.label).join(', ')}</span>. Add them under Details, Contacts or Price list.
              </p>
            ) : (
              <p className="mb-3 text-footnote text-label-2">All {agreement.fields.length} fields are filled from the profile.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {canSendToDraftSmith && !open ? (
                <Button disabled={missing.length > 0} loading={a.pending} onClick={() => a.run(() => sendResellerAgreement(reseller.id, renewal && contracts.length > 0).then((r) => (r.ok ? { ok: true, message: r.message } : r)))}>
                  <FileSignature className="size-4" aria-hidden /> {renewal && contracts.length ? 'Generate renewal' : 'Generate agreement'}
                </Button>
              ) : null}
              {mockDraftSmith && open && editable ? (
                <>
                  <Button variant="secondary" loading={a.pending} onClick={() => a.run(() => simulateResellerAgreementEvent(reseller.id, 'contract.sent').then((r) => (r.ok ? { ok: true, message: r.message } : r)))}>
                    Simulate sent
                  </Button>
                  <Button variant="secondary" loading={a.pending} onClick={() => a.run(() => simulateResellerAgreementEvent(reseller.id, 'contract.signed').then((r) => (r.ok ? { ok: true, message: r.message } : r)))}>
                    Simulate signed
                  </Button>
                </>
              ) : null}
            </div>
            {mockDraftSmith ? <p className="mt-2 text-caption text-label-2">DraftSmith is in mock mode — the simulate buttons play the webhook events.</p> : null}
          </>
        ) : null}
        {a.message ? <p role="status" className="mt-3 text-footnote text-positive">{a.message}</p> : null}
        <FormError>{a.error}</FormError>
      </Card>

      <Card title="Documents" subtitle="Reminders show 60 and 30 days before a document expires.">
        {uploads.length === 0 ? <p className="mb-4 text-subhead text-label-2">No documents uploaded yet.</p> : null}
        <ul className="mb-4 divide-y divide-separator">
          {uploads.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 py-2.5">
              <span className="min-w-0">
                <span className="block truncate font-medium">{DOC_TYPE_LABEL[d.type] ?? d.type}</span>
                <span className="block truncate text-footnote text-label-2">
                  {d.fileName} · {d.expiresAt ? `expires ${dateLabel(d.expiresAt)}` : 'no expiry'}
                </span>
              </span>
              <span className="flex shrink-0 items-center">
                {d.expiry === 'expired' ? <Badge tone="negative">Expired</Badge> : d.expiry === 'due_30' ? <Badge tone="negative">Within 30 days</Badge> : d.expiry === 'due_60' ? <Badge tone="caution">Within 60 days</Badge> : null}
                {d.stored ? (
                  <a href={`/api/resellers/${reseller.id}/documents/${d.id}`} aria-label={`Download ${d.fileName}`} className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
                    <Download className="size-4" aria-hidden />
                  </a>
                ) : null}
                {editable ? (
                  <button type="button" aria-label={`Remove ${d.fileName}`} onClick={() => up.run(() => deleteResellerDocument(reseller.id, d.id))} className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {editable ? (
          <form
            ref={formRef}
            className="grid gap-3 rounded-[var(--radius-control)] bg-surface-2 p-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              fd.set('resellerId', reseller.id);
              up.run(() => uploadResellerDocument(fd), () => formRef.current?.reset());
            }}
          >
            <Field label="Type">
              {(id) => (
                <select id={id} name="type" defaultValue="bbbee" className={inputCls}>
                  {['agreement', 'addendum', 'bbbee', 'registration', 'tax_clearance', 'other'].map((t) => (
                    <option key={t} value={t}>
                      {DOC_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Expires (optional)">{(id) => <input id={id} type="date" name="expiresAt" className={inputCls} />}</Field>
            <Field label="File" className="sm:col-span-2">
              {(id) => <input id={id} type="file" name="file" required className="block w-full text-subhead file:mr-3 file:min-h-11 file:rounded-[var(--radius-control)] file:border-0 file:bg-surface file:px-4 file:font-semibold file:text-accent" />}
            </Field>
            <div className="flex items-center justify-end gap-3 sm:col-span-2">
              <FormError>{up.error}</FormError>
              <Button type="submit" variant="secondary" loading={up.pending}>
                <Upload className="size-4" aria-hidden /> Upload
              </Button>
            </div>
          </form>
        ) : null}
      </Card>
    </div>
  );
}

// ───────────── Notes & activity ─────────────

export function NotesPanel({ reseller, notes, editable }: ProfileProps) {
  const [kind, setKind] = useState<'note' | 'meeting' | 'review' | 'issue'>('meeting');
  const [body, setBody] = useState('');
  const a = useAction();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {editable ? (
        <form
          className="space-y-3 rounded-[var(--radius-card)] bg-surface p-5 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            a.run(() => addResellerNote(reseller.id, { kind, body }), () => setBody(''));
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="note-kind" className="text-footnote font-medium text-label-2">
              Add a
            </label>
            <select id="note-kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="min-h-11 rounded-[var(--radius-control)] bg-surface-2 px-3 text-subhead">
              {Object.entries(NOTE_KIND_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l.toLowerCase()}
                </option>
              ))}
            </select>
          </div>
          <label htmlFor="note-body" className="sr-only">
            Note
          </label>
          <textarea id="note-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={4000} placeholder="What was discussed, agreed or raised?" className="w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 py-2.5 text-body" />
          <div className="flex items-center justify-end gap-3">
            <FormError>{a.error}</FormError>
            <Button type="submit" loading={a.pending} disabled={body.trim().length < 2}>
              Add
            </Button>
          </div>
        </form>
      ) : null}
      {notes.length === 0 ? <p className="py-6 text-center text-subhead text-label-2">No notes yet.</p> : null}
      <ol className="space-y-3">
        {notes.map((n) => (
          <li key={n.id} className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
            <div className="mb-1 flex flex-wrap items-center gap-2 text-footnote text-label-2">
              <Badge tone={n.kind === 'issue' ? 'caution' : 'neutral'}>{NOTE_KIND_LABEL[n.kind] ?? n.kind}</Badge>
              <span>
                {n.author} · {new Date(n.createdAt).toLocaleString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <p className="whitespace-pre-wrap text-body">{n.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A rand amount that can be blank (blank = use the default shown as the placeholder). */
function NullableRand({ label, value, onChange, disabled, placeholder }: { label: string; value: number | null; onChange: (n: number | null) => void; disabled?: boolean; placeholder: string }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [invalid, setInvalid] = useState(false);
  return (
    <div className="flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 focus-within:border-accent aria-[invalid=true]:border-negative" aria-invalid={invalid || undefined}>
      <span className="text-label-2" aria-hidden>
        R
      </span>
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        placeholder={placeholder.replace(/^R\s?/, '')}
        disabled={disabled}
        onChange={(e) => {
          const t = e.target.value.replace(/[\s,]/g, '');
          setText(e.target.value);
          if (t === '') {
            setInvalid(false);
            return onChange(null);
          }
          const n = Number(t);
          const ok = Number.isFinite(n) && n >= 0;
          setInvalid(!ok);
          if (ok) onChange(n);
        }}
        className="num min-w-0 flex-1 bg-transparent text-right text-body outline-none placeholder:text-label-2"
      />
    </div>
  );
}

/** A coordinate that may be blank: blank means "use the country centre". */
function CoordField({ label, hint, value, min, max, onChange, disabled }: { label: string; hint: string; value: number | null; min: number; max: number; onChange: (n: number | null) => void; disabled?: boolean }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [error, setError] = useState<string | null>(null);
  return (
    <Field label={label} hint={error ?? hint}>
      {(id) => (
        <input
          id={id}
          inputMode="decimal"
          value={text}
          placeholder="Blank = country centre"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            const t = e.target.value.replace('−', '-');
            setText(e.target.value);
            if (!t.trim()) {
              setError(null);
              return onChange(null);
            }
            const n = Number(t);
            if (!Number.isFinite(n) || n < min || n > max) return setError(`Enter a number from ${min} to ${max}.`);
            setError(null);
            onChange(n);
          }}
          className={inputCls}
        />
      )}
    </Field>
  );
}
