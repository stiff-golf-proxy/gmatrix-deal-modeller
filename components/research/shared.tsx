'use client';

import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Radio, RadioTower, ShieldQuestion, Trash2, WifiOff, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { confirmEvidence, deleteEvidence } from '@/app/actions/research';
import { cn } from '@/components/ui/cn';
import { formatNumber } from '@/lib/format';
import type { EvidenceView, RunView } from '@/lib/research/load';
import { coverageFlag, isUnsourced, type CoverageFlag, type NetworkStatus } from '@/lib/research/ranking';

type ActionResult = { ok: true } | { ok: false; error: string };

/** Run a server action with pending state and a plain-language error. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult | { ok: boolean; error?: string }>, onOk?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(('error' in r && r.error) || 'Something went wrong.');
      else {
        onOk?.();
        router.refresh();
      }
    });
  return { pending, error, setError, run };
}

export function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-1.5 text-footnote text-negative">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {error}
    </p>
  );
}

const FLAG: Record<CoverageFlag, { label: string; cls: string; icon: typeof Radio }> = {
  SIGFOX: { label: 'Sigfox', cls: 'bg-positive-soft text-positive', icon: RadioTower },
  LORAWAN_ONLY: { label: 'LoRaWAN only', cls: 'bg-caution-soft text-caution', icon: Radio },
  NO_NETWORK: { label: 'No supported network', cls: 'bg-negative-soft text-negative', icon: WifiOff },
  UNCHECKED: { label: 'Coverage not checked', cls: 'bg-surface-2 text-label-2', icon: ShieldQuestion },
};

/** Coverage is a flag on the row — never a reason to hide a country. */
export function CoverageBadge({ sigfoxStatus, lorawanStatus, lorawanBand, className }: { sigfoxStatus: NetworkStatus; lorawanStatus: NetworkStatus; lorawanBand: string | null; className?: string }) {
  const flag = coverageFlag({ sigfoxStatus, lorawanStatus });
  const { label, cls, icon: Icon } = FLAG[flag];
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-caption font-semibold', cls, className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
      {flag === 'LORAWAN_ONLY' && lorawanBand ? <span className="font-normal">· {lorawanBand}</span> : null}
      {flag === 'SIGFOX' && sigfoxStatus === 'PARTIAL' ? <span className="font-normal">· partial</span> : null}
    </span>
  );
}

export const STAGE_LABEL: Record<string, string> = { CANDIDATE: 'Candidate', SHORTLISTED: 'Shortlisted', PROFILED: 'Profiled', ACTIVE: 'Active', PARKED: 'Parked' };

export function UnsourcedBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-caution-soft px-2 py-0.5 text-caption font-semibold text-caution" title="Claims without a source are excluded from scoring until a person confirms them.">
      <AlertTriangle className="size-3.5" aria-hidden />
      {count} unsourced
    </span>
  );
}

/**
 * Local edit state that follows the server: when the saved value changes (a research run finished,
 * another person saved), the field resets to it. Edits in progress survive ordinary refreshes.
 */
export function useSynced<T>(server: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const sig = JSON.stringify(server);
  const [value, setValue] = useState(server);
  const [seen, setSeen] = useState(sig);
  if (seen !== sig) {
    setSeen(sig);
    setValue(server);
  }
  return [value, setValue];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
/** South African time (UTC+2, no daylight saving), built by hand so server and browser render the same text. */
const sast = (iso: string) => new Date(new Date(iso).getTime() + 2 * 3600_000);
export const fmtDate = (iso: string) => {
  const d = sast(iso);
  return `${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
export const fmtDateTime = (iso: string) => {
  const d = sast(iso);
  return `${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};

/** Evidence with its source one click away; AI-proposed items can be confirmed or removed. */
export function EvidenceList({ items, editable, empty = 'No evidence yet.' }: { items: EvidenceView[]; editable: boolean; empty?: string }) {
  const { pending, error, run } = useAction();
  if (!items.length) return <p className="text-footnote text-label-2">{empty}</p>;
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {items.map((e) => {
          const unsourced = isUnsourced(e);
          return (
            <li key={e.id} className={cn('rounded-lg border p-3 text-footnote', unsourced ? 'border-dashed border-caution bg-caution-soft/40' : 'border-separator bg-surface')}>
              <p className="text-subhead text-label">
                {e.claim}
                {e.value !== null ? (
                  <span className="num ml-1 font-semibold">
                    ({formatNumber(e.value, Number.isInteger(e.value) ? 0 : 2)}
                    {e.unit ? ` ${e.unit}` : ''})
                  </span>
                ) : null}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-label-2">
                {e.sourceUrl ? (
                  <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-center gap-1 truncate text-accent hover:underline">
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{e.sourceTitle || new URL(e.sourceUrl).hostname}</span>
                  </a>
                ) : (
                  <span className="font-semibold text-caution">Unsourced</span>
                )}
                <span>Retrieved {fmtDate(e.retrievedAt)}</span>
                {e.confirmedAt ? (
                  <span className="inline-flex items-center gap-1 text-positive">
                    <CheckCircle2 className="size-3.5" aria-hidden />
                    Confirmed{e.confirmedByName ? ` by ${e.confirmedByName}` : ''}
                  </span>
                ) : (
                  <span>AI-proposed, not confirmed</span>
                )}
                {editable ? (
                  <span className="ml-auto flex gap-1">
                    {!e.confirmedAt ? (
                      <button type="button" disabled={pending} onClick={() => run(() => confirmEvidence(e.id))} className="min-h-8 rounded-md px-2 font-semibold text-accent hover:bg-accent-soft">
                        Confirm
                      </button>
                    ) : null}
                    <button type="button" disabled={pending} aria-label="Remove evidence" onClick={() => run(() => deleteEvidence(e.id))} className="flex min-h-8 items-center rounded-md px-2 text-label-2 hover:bg-negative-soft hover:text-negative">
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <ErrorLine error={error} />
    </div>
  );
}

export const RUN_LABEL: Record<string, string> = {
  COUNTRY_SCORES: 'Country research',
  COUNTRY_PROFILE: 'Country profile',
  COVERAGE_CHECK: 'Coverage check',
  FIND_RESELLERS: 'Reseller search',
  CANDIDATE_PROFILE: 'Candidate profile',
};

/** Refresh the page every few seconds while any run is in progress. */
export function usePollWhileRunning(runs: RunView[]) {
  const router = useRouter();
  const running = runs.some((r) => r.status === 'RUNNING');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 2500);
    return () => clearInterval(t);
  }, [running, router]);
  return running;
}

export function RunsList({ runs, empty = 'No research has run yet.' }: { runs: RunView[]; empty?: string }) {
  usePollWhileRunning(runs);
  if (!runs.length) return <p className="text-footnote text-label-2">{empty}</p>;
  return (
    <ul className="divide-y divide-separator" aria-live="polite">
      {runs.map((r) => (
        <li key={r.id} className="flex items-start gap-2.5 py-2.5 text-footnote">
          {r.status === 'RUNNING' ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-accent" aria-hidden /> : r.status === 'SUCCEEDED' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden /> : <XCircle className="mt-0.5 size-4 shrink-0 text-negative" aria-hidden />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-label">
              {RUN_LABEL[r.type] ?? r.type}
              <span className="ml-2 font-normal text-label-2">
                {fmtDateTime(r.startedAt)} · {r.startedBy ?? 'scheduled job'}
              </span>
            </p>
            <p className={cn(r.status === 'FAILED' ? 'text-negative' : 'text-label-2')}>{r.status === 'RUNNING' ? (r.progress ?? 'Working…') : r.status === 'FAILED' ? r.error : r.outcome}</p>
            {r.status !== 'RUNNING' && (r.searches || r.costZar) ? (
              <p className="num text-caption text-label-3">
                {r.searches} search{r.searches === 1 ? '' : 'es'} · R{r.costZar.toFixed(2)}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export const scoreText = (v: number | null) => (v === null ? '—' : v.toFixed(1));
