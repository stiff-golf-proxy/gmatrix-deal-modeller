'use client';

import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/components/ui/cn';
import { checkApproval, type ApprovalRules, type ScenarioResult } from '@/lib/engine';
import { formatMonths, formatPercent, formatRand } from '@/lib/format';

const IRR_NOTE: Record<ScenarioResult['irrStatus'], string> = {
  OK: '',
  NO_INVESTMENT: 'n/a — no cash invested',
  NO_SIGN_CHANGE: 'n/a',
  NOT_FOUND: 'n/a',
};

export function headline(r: ScenarioResult) {
  return r.type === 'SALE'
    ? { label: 'Hardware sale value', value: formatRand(r.revenue.hardware) }
    : { label: 'Monthly recurring revenue', value: formatRand(r.mrr) };
}

/** Live results for the open scenario. Every figure comes from the engine; nothing is rounded until here. */
export function ResultsPanel({ result, error, rules, className }: { result: ScenarioResult | null; error: string | null; rules: ApprovalRules; className?: string }) {
  if (!result) {
    return (
      <div className={cn('rounded-[var(--radius-card)] bg-surface p-5 shadow-card', className)}>
        <p className="text-subhead text-label-2">{error ?? 'Add a product to see results.'}</p>
      </div>
    );
  }
  const h = headline(result);
  const approval = checkApproval(result, rules);
  const hwShare = result.revenue.total > 0 ? result.revenue.hardware / result.revenue.total : 0;
  return (
    <section aria-label="Results" aria-live="polite" className={cn('space-y-4 rounded-[var(--radius-card)] bg-surface p-5 shadow-card', className)}>
      <div>
        <div className="text-footnote font-medium text-label-2">{h.label}</div>
        <div className="num text-[34px] font-semibold leading-[41px] tracking-tight">{h.value}</div>
        <div className="text-footnote text-label-2">
          {result.units} unit{result.units === 1 ? '' : 's'} · {result.termMonths} months · excl. VAT
        </div>
      </div>

      <dl className="space-y-2 border-t border-separator pt-3 text-subhead">
        <Metric label="Gross margin" value={formatPercent(result.grossMargin.total)} tone={result.grossMargin.total !== null && result.grossMargin.total < 0 ? 'negative' : undefined} />
        <Metric label="Gross profit" value={formatRand(result.grossProfit.total)} />
        <Metric label="NPV" value={formatRand(result.npv)} />
        <Metric label="Payback" value={formatMonths(result.paybackMonth)} />
        <Metric label="Peak cash need" value={formatRand(result.peakCashRequirement)} strong />
        <Metric label="IRR" value={result.irr === null ? IRR_NOTE[result.irrStatus] : result.irr > 10 ? 'Over 1 000%' : formatPercent(result.irr, 0)} />
        <Metric label="Contract value" value={formatRand(result.tcv)} />
      </dl>

      <div className="space-y-1.5 border-t border-separator pt-3">
        <div className="flex justify-between text-footnote text-label-2">
          <span>
            <span className="mr-1 inline-block size-2 rounded-full bg-[var(--series-hardware)]" aria-hidden />
            Hardware {formatRand(result.revenue.hardware)}
          </span>
          <span>
            <span className="mr-1 inline-block size-2 rounded-full bg-[var(--series-annuity)]" aria-hidden />
            Annuity {formatRand(result.revenue.annuity)}
          </span>
        </div>
        <div className="flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Revenue ${formatPercent(hwShare, 0)} hardware, ${formatPercent(1 - hwShare, 0)} annuity`}>
          <span className="bg-[var(--series-hardware)]" style={{ width: `${hwShare * 100}%` }} />
          <span className="flex-1 bg-[var(--series-annuity)]" />
        </div>
      </div>

      <Sparkline result={result} />

      {approval.required ? (
        <div className="space-y-1.5 rounded-[var(--radius-control)] bg-caution-soft p-3">
          <Badge tone="caution">Needs Management approval</Badge>
          <ul className="space-y-0.5 text-footnote text-label">
            {approval.reasons.map((r) => (
              <li key={r.rule}>
                {r.rule === 'MARGIN_FLOOR' ? r.message : r.rule === 'PEAK_CASH' ? `Peak cash ${formatRand(r.actual)} is over the ${formatRand(r.limit)} limit.` : `Contract value ${formatRand(r.actual)} is over the ${formatRand(r.limit)} threshold.`}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Badge tone="positive">Within approval limits</Badge>
      )}

      {result.warnings.length ? (
        <ul className="space-y-1">
          {result.warnings.map((w) => (
            <li key={w} className="flex gap-1.5 text-footnote text-caution">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {w}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Metric({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'negative' }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={strong ? 'font-semibold text-label' : 'text-label-2'}>{label}</dt>
      <dd className={cn('num text-right', strong && 'font-semibold', tone === 'negative' && 'text-negative')}>{value}</dd>
    </div>
  );
}

/** Cumulative cash over the horizon, zero line, payback marker. Full charts arrive in step 5. */
function Sparkline({ result }: { result: ScenarioResult }) {
  const pts = result.months.map((m) => m.cumulative);
  const W = 260;
  const H = 64;
  const min = Math.min(0, ...pts);
  const max = Math.max(0, ...pts);
  const span = max - min || 1;
  const x = (i: number) => (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * W);
  const y = (v: number) => H - 4 - ((v - min) / span) * (H - 8);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const pb = result.paybackMonth;
  return (
    <figure className="border-t border-separator pt-3">
      <figcaption className="mb-1 text-footnote text-label-2">Cumulative cash</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full" role="img" aria-label={`Cumulative cash from ${formatRand(pts[0] ?? 0)} to ${formatRand(pts.at(-1) ?? 0)}; lowest ${formatRand(min)}.`} preserveAspectRatio="none">
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--separator-strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {pb !== null && pb > 0 && pb < pts.length ? <circle cx={x(pb)} cy={y(pts[pb]!)} r="3" fill="var(--accent)" /> : null}
      </svg>
    </figure>
  );
}
