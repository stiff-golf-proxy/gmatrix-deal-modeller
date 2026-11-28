'use client';

import { AlertTriangle, CheckCircle2, FileSignature, Plus, Send, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { saveAgreementSetup, sendToDraftSmith, simulateContractEvent } from '@/app/actions/agreements';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { cn } from '@/components/ui/cn';
import { formatRand } from '@/lib/format';

export interface PreflightField {
  key: string;
  label: string;
  type: string;
  required: boolean;
  value: unknown;
  source: string | null;
  missing: boolean;
}

export interface PreflightData {
  dealId: string;
  summary: string;
  blockers: string[];
  stage: string;
  uncovered: boolean;
  features: string[];
  pack: { templateId: string; name: string; reason: string; overridden: boolean; status: string | null; contractId: string | null; fields: PreflightField[] }[];
  inputs: { key: string; label: string; type: string; required: boolean }[];
  setup: { inputs: Record<string, string>; add: string[]; remove: string[]; overrideReason: string };
  ruleTemplates: string[]; // templates the rules chose (before overrides)
  templates: { id: string; name: string }[];
  alreadySent: boolean;
  mock: boolean;
  canSend: boolean;
}

function show(v: unknown, type: string): string {
  if (v === null || v === undefined || v === '') return '—';
  if (type === 'money' && typeof v === 'number') return formatRand(v, 2);
  if (type === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return `${v.length} line${v.length === 1 ? '' : 's'}`;
  return String(v);
}

export function AgreementPreflight({ d }: { d: PreflightData }) {
  const router = useRouter();
  const [features, setFeatures] = useState(d.features);
  const [inputs, setInputs] = useState(d.setup.inputs);
  const [add, setAdd] = useState(d.setup.add);
  const [remove, setRemove] = useState(d.setup.remove);
  const [reason, setReason] = useState(d.setup.overrideReason);
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const overridden = add.length > 0 || remove.length > 0;

  const save = (next: Partial<{ features: string[]; inputs: Record<string, string>; add: string[]; remove: string[]; overrideReason: string }> = {}) =>
    start(async () => {
      const r = await saveAgreementSetup(d.dealId, { features: (next.features ?? features) as ('SLA' | 'PERSONAL_DATA')[], inputs: next.inputs ?? inputs, add: next.add ?? add, remove: next.remove ?? remove, overrideReason: next.overrideReason ?? reason });
      if (!r.ok) setMsg({ ok: false, text: r.error });
      router.refresh();
    });

  const send = () =>
    start(async () => {
      const r = await sendToDraftSmith(d.dealId);
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      setConfirming(false);
      router.refresh();
    });

  const simulate = (event: 'contract.viewed' | 'contract.signed') =>
    start(async () => {
      const r = await simulateContractEvent(d.dealId, event);
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      router.refresh();
    });

  const addable = d.templates.filter((t) => !d.pack.some((p) => p.templateId === t.id));
  const sent = d.pack.length > 0 && d.pack.every((p) => p.contractId);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-8">
        <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
          <h2 className="text-footnote font-semibold uppercase tracking-[0.04em] text-label-2">In plain English</h2>
          <p className="mt-2 text-title-3 font-normal leading-7">{d.summary}</p>
        </section>

        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">About this deal</h2>
          <div className="rounded-[var(--radius-card)] bg-surface px-4 py-1 shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {(
              [
                ['SLA', 'An SLA has been quoted', 'Adds the Service Level Agreement.'],
                ['PERSONAL_DATA', 'Personal data will be processed', 'Adds the POPIA Data Processing Addendum.'],
              ] as const
            ).map(([k, label, hint]) => (
              <ToggleRow
                key={k}
                label={label}
                hint={hint}
                checked={features.includes(k)}
                disabled={sent}
                onChange={(on) => {
                  const next = on ? [...features, k] : features.filter((f) => f !== k);
                  setFeatures(next);
                  save({ features: next });
                }}
              />
            ))}
          </div>
        </section>

        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Agreement pack</h2>
          {d.uncovered && d.pack.length === 0 ? (
            <p className="rounded-[var(--radius-card)] bg-caution-soft px-4 py-3 text-subhead">No selection rule covers this deal. Add the agreements it needs below, and ask an Admin to add a rule in Settings → Agreements.</p>
          ) : null}
          <ul className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {d.pack.map((p) => (
              <li key={p.templateId} className="px-4 py-3">
                <div className="flex items-start gap-3">
                  <FileSignature className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-body font-medium">{p.name}</span>
                      {p.overridden ? <Badge tone="caution">Added by you</Badge> : null}
                      {p.status ? <Badge tone={p.status === 'signed' ? 'positive' : p.status === 'failed' ? 'negative' : 'neutral'}>{p.status === 'generated' ? 'Generated in DraftSmith' : p.status[0]!.toUpperCase() + p.status.slice(1)}</Badge> : null}
                      {p.fields.some((f) => f.missing) ? <Badge tone="negative">{p.fields.filter((f) => f.missing).length} missing</Badge> : null}
                    </div>
                    <p className="text-footnote text-label-2">{p.reason.split(' — ')[1] ?? p.reason}</p>
                  </div>
                  {!sent ? (
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => {
                        const nextAdd = add.filter((x) => x !== p.templateId);
                        const nextRemove = d.ruleTemplates.includes(p.templateId) ? [...remove, p.templateId] : remove;
                        setAdd(nextAdd);
                        setRemove(nextRemove);
                        save({ add: nextAdd, remove: nextRemove });
                      }}
                      className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  ) : null}
                </div>
                <div className="-mx-4 mt-1">
                  <Disclosure label="Fields" summary={`${p.fields.length} · ${p.fields.filter((f) => f.missing).length ? `${p.fields.filter((f) => f.missing).length} missing` : 'all filled'}`}>
                    <table className="w-full text-subhead">
                      <caption className="sr-only">Fields for {p.name}</caption>
                      <tbody className="divide-y divide-separator">
                        {p.fields.map((f) => (
                          <tr key={f.key} className={cn(f.missing && 'bg-negative-soft')}>
                            <th scope="row" className="py-2 pr-3 text-left font-normal">
                              {f.label}
                              {f.required ? <span className="text-label-2"> *</span> : null}
                            </th>
                            <td className="num py-2 pr-3 text-right">{f.missing ? <span className="text-negative">Missing</span> : show(f.value, f.type)}</td>
                            <td className="w-24 py-2 text-right">{f.source ? <span className="rounded-full bg-surface-2 px-2 py-0.5 text-caption text-label-2">{f.source}</span> : null}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Disclosure>
                </div>
              </li>
            ))}
          </ul>
          {!sent && addable.length ? (
            <div className="flex items-center gap-2 px-4 pt-1">
              <Plus className="size-4 text-accent" aria-hidden />
              <label htmlFor="add-agreement" className="sr-only">
                Add an agreement
              </label>
              <select
                id="add-agreement"
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  const nextRemove = remove.filter((x) => x !== id);
                  const nextAdd = d.ruleTemplates.includes(id) ? add : [...add, id];
                  setAdd(nextAdd);
                  setRemove(nextRemove);
                  save({ add: nextAdd, remove: nextRemove });
                }}
                className="min-h-11 flex-1 bg-transparent text-body text-accent focus:outline-none"
              >
                <option value="">Add an agreement</option>
                {addable.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {overridden && !sent ? (
            <div className="px-4 pt-2">
              <label htmlFor="override-reason" className="mb-1 block text-footnote font-medium text-label-2">
                Why are you changing the pack? (logged)
              </label>
              <input id="override-reason" value={reason} onChange={(e) => setReason(e.target.value)} onBlur={() => save({ overrideReason: reason })} className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body" />
            </div>
          ) : null}
        </section>

        {d.inputs.length ? (
          <section className="space-y-1.5">
            <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">Details the agreements need</h2>
            <div className="grid gap-4 rounded-[var(--radius-card)] bg-surface p-4 shadow-card sm:grid-cols-2">
              {d.inputs.map((i) => (
                <div key={i.key} className="min-w-0">
                  <label htmlFor={`in-${i.key}`} className="mb-1 block px-1 text-footnote font-medium text-label-2">
                    {i.label}
                    {i.required ? ' *' : ''}
                  </label>
                  {i.type === 'longtext' ? (
                    <textarea id={`in-${i.key}`} rows={3} disabled={sent} value={inputs[i.key] ?? ''} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.value })} onBlur={() => save()} className="w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 py-2 text-body" />
                  ) : (
                    <input
                      id={`in-${i.key}`}
                      type={i.type === 'date' ? 'date' : i.type === 'number' ? 'number' : 'text'}
                      disabled={sent}
                      value={inputs[i.key] ?? ''}
                      onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.value })}
                      onBlur={() => save()}
                      aria-invalid={i.required && !inputs[i.key] ? true : undefined}
                      className={cn('min-h-11 w-full rounded-[var(--radius-control)] border bg-surface px-3 text-body', i.required && !inputs[i.key] ? 'border-negative' : 'border-separator-strong')}
                    />
                  )}
                </div>
              ))}
            </div>
            <p className="px-4 text-footnote text-label-2">Saved as you leave each field. Missing customer details (registration number, address) are fixed on the customer’s page.</p>
          </section>
        ) : null}
      </div>

      <aside className="min-w-0">
        <div className="sticky top-28 space-y-4 rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
          {sent ? (
            <>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-positive" aria-hidden />
                <h2 className="text-headline font-semibold">In DraftSmith</h2>
              </div>
              <p className="text-subhead text-label-2">{d.stage === 'SIGNED' ? 'Every agreement is signed. The deal now counts towards Overhead Coverage.' : 'Agreements are generated in DraftSmith. Status updates arrive automatically when the customer views and signs.'}</p>
              {d.mock && d.stage !== 'SIGNED' ? (
                <div className="space-y-2 border-t border-separator pt-3">
                  <p className="text-footnote text-label-2">Testing with the mock DraftSmith:</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => simulate('contract.viewed')} disabled={pending}>
                      Simulate viewed
                    </Button>
                    <Button variant="secondary" onClick={() => simulate('contract.signed')} disabled={pending}>
                      Simulate signed
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <h2 className="text-headline font-semibold">Ready to send?</h2>
              {d.blockers.length ? (
                <ul className="space-y-1.5">
                  {d.blockers.map((b) => (
                    <li key={b} className="flex gap-2 text-subhead">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-caution" aria-hidden />
                      {b}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-subhead text-label-2">
                  {d.pack.length} agreement{d.pack.length === 1 ? '' : 's'}, every required field filled. Nothing goes to DraftSmith until you confirm.
                </p>
              )}
              {confirming ? (
                <div className="space-y-2 rounded-[var(--radius-control)] bg-surface-2 p-3">
                  <p className="text-subhead">Send {d.pack.length} agreement{d.pack.length === 1 ? '' : 's'} to DraftSmith now?</p>
                  <div className="flex gap-2">
                    <Button onClick={send} loading={pending}>
                      <Send className="size-4" aria-hidden /> Confirm and send
                    </Button>
                    <Button variant="plain" onClick={() => setConfirming(false)} disabled={pending}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button size="lg" onClick={() => setConfirming(true)} disabled={d.blockers.length > 0 || !d.canSend || pending || (overridden && !reason.trim())}>
                  <Send className="size-4" aria-hidden /> Send to DraftSmith
                </Button>
              )}
              {overridden && !reason.trim() ? <p className="text-footnote text-caution">Give a reason for changing the pack before sending.</p> : null}
            </>
          )}
          {msg ? msg.ok ? <FormNotice>{msg.text}</FormNotice> : <FormError>{msg.text}</FormError> : null}
        </div>
      </aside>
    </div>
  );
}

function ToggleRow({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={cn('flex min-h-11 cursor-pointer items-center justify-between gap-4 py-2', disabled && 'cursor-default opacity-60')}>
      <span>
        <span className="block text-body">{label}</span>
        <span className="block text-footnote text-label-2">{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-[var(--accent)]" />
    </label>
  );
}

