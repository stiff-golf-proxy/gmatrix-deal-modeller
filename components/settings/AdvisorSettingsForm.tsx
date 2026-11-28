'use client';

import { useState, useTransition } from 'react';
import { saveAdvisorSettings } from '@/app/actions/advisor';
import { FormError } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/components/ui/cn';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';

type Settings = { model: 'claude-sonnet-5-5' | 'claude-opus-5-5'; monthlyBudgetZar: number; usdToZar: number; businessContext: string; enabled: boolean };

export function AdvisorSettingsForm({ editable, initial, status, statusOk, month, usage, conversations, actions }: { editable: boolean; initial: Settings; status: string; statusOk: boolean; month: string; usage: { name: string; requests: number; input: number; output: number; cacheRead: number; costZar: number }[]; conversations: number; actions: number }) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const spent = usage.reduce((s, u) => s + u.costZar, 0);
  const share = v.monthlyBudgetZar ? spent / v.monthlyBudgetZar : null;
  return (
    <>
      <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card">
        <p className={cn('mb-4 rounded-[var(--radius-control)] px-3 py-2 text-subhead', statusOk ? 'bg-positive-soft text-positive' : 'bg-caution-soft text-caution')}>{status}</p>
        <div className="mb-1 flex items-baseline justify-between">
          <h2 className="text-headline font-semibold">Usage in {new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
          <span className="num text-subhead">
            {formatRand(spent, 2)} of {formatRand(v.monthlyBudgetZar)}
          </span>
        </div>
        <div className="mb-2 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Budget used" aria-valuenow={Math.round((share ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn('h-full rounded-full', (share ?? 0) >= 1 ? 'bg-negative' : (share ?? 0) > 0.8 ? 'bg-caution' : 'bg-[var(--series-annuity)]')} style={{ width: `${Math.min(1, share ?? 0) * 100}%` }} />
        </div>
        <p className="mb-4 text-footnote text-label-2">
          {formatPercent(share, 0)} of the budget · {conversations} conversation{conversations === 1 ? '' : 's'} · {actions} change{actions === 1 ? '' : 's'} made through the advisor (all in the audit log). Estimated at list prices and R {v.usdToZar} per US dollar. When the budget is used up the advisor pauses until next month.
        </p>
        {usage.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-subhead">
              <thead className="border-b border-separator text-footnote text-label-2">
                <tr>
                  <th scope="col" className="py-2 text-left font-medium">User</th>
                  <th scope="col" className="py-2 text-right font-medium">Replies</th>
                  <th scope="col" className="py-2 text-right font-medium">Input tokens</th>
                  <th scope="col" className="py-2 text-right font-medium">Output tokens</th>
                  <th scope="col" className="py-2 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-separator">
                {usage.map((u) => (
                  <tr key={u.name}>
                    <td className="py-2">{u.name}</td>
                    <td className="num py-2 text-right">{u.requests}</td>
                    <td className="num py-2 text-right">{formatNumber(u.input + u.cacheRead)}</td>
                    <td className="num py-2 text-right">{formatNumber(u.output)}</td>
                    <td className="num py-2 text-right">{formatRand(u.costZar, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-subhead text-label-2">No advisor use yet this month.</p>
        )}
      </section>

      <form
        className="space-y-5 rounded-[var(--radius-card)] bg-surface p-5 shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          start(async () => {
            const r = await saveAdvisorSettings(v);
            if (!r.ok) return setError(r.error);
            setError(null);
            setSaved(true);
          });
        }}
      >
        <fieldset disabled={!editable} className="space-y-5">
          <legend className="sr-only">Advisor settings</legend>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} className="size-5 accent-[var(--accent)]" />
            <span>
              <span className="block text-body">Advisor switched on</span>
              <span className="block text-footnote text-label-2">Turn off to hide answers for everyone; conversations are kept.</span>
            </span>
          </label>
          <div className="space-y-1.5">
            <span className="block px-1 text-footnote font-medium text-label-2">Model</span>
            <SegmentedControl
              label="Model"
              value={v.model}
              onChange={(model) => setV({ ...v, model })}
              segments={[
                { value: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
                { value: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
              ]}
            />
            <p className="px-1 text-footnote text-label-2">Sonnet is faster and cheaper; Opus is for deeper analysis and costs about twice as much per message.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField label="Monthly budget" prefix="R" decimals={0} value={v.monthlyBudgetZar} onChange={(monthlyBudgetZar) => setV({ ...v, monthlyBudgetZar })} hint="0 = no limit" />
            <NumberField label="Rand per US dollar (for the estimate)" prefix="R" decimals={2} value={v.usdToZar} onChange={(usdToZar) => setV({ ...v, usdToZar })} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="advisor-context" className="block px-1 text-footnote font-medium text-label-2">
              Business context
            </label>
            <textarea id="advisor-context" rows={8} maxLength={6000} value={v.businessContext} onChange={(e) => setV({ ...v, businessContext: e.target.value })} className="w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 py-2.5 text-body" />
            <p className="px-1 text-footnote text-label-2">What the advisor knows about G Matrix: strategy, products, customers, tone. The rules on numbers, permissions and approval limits are built in and can’t be changed here.</p>
          </div>
        </fieldset>
        {editable ? (
          <div className="flex items-center justify-end gap-3">
            {saved ? (
              <span role="status" className="text-footnote text-positive">
                Saved — applies to new conversations
              </span>
            ) : null}
            <FormError>{error}</FormError>
            <Button type="submit" loading={pending}>
              Save
            </Button>
          </div>
        ) : (
          <p className="text-footnote text-label-2">Only Admin can change these settings.</p>
        )}
      </form>
    </>
  );
}
