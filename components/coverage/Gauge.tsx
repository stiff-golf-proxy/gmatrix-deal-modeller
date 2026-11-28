import { formatPercent } from '@/lib/format';

/** Semicircle gauge: contracted coverage solid, the weighted pipeline as a lighter extension. */
export function Gauge({ ratio, projected }: { ratio: number | null; projected: number | null }) {
  const r = 80;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const arc = (from: number, to: number) => {
    const a0 = Math.PI * (1 - clamp(from));
    const a1 = Math.PI * (1 - clamp(to));
    const p = (a: number) => `${100 + r * Math.cos(a)} ${100 - r * Math.sin(a)}`;
    return `M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`;
  };
  const v = ratio ?? 0;
  const pv = projected ?? v;
  return (
    <svg viewBox="0 0 200 116" className="w-full max-w-[240px]" role="img" aria-label={`Coverage ${formatPercent(ratio, 0)} contracted${projected !== null ? `, ${formatPercent(projected, 0)} with the weighted pipeline` : ''}`}>
      <path d={arc(0, 1)} fill="none" stroke="var(--surface-2)" strokeWidth="16" strokeLinecap="round" />
      {pv > v ? <path d={arc(v, pv)} fill="none" stroke="var(--series-annuity)" strokeOpacity="0.3" strokeWidth="16" /> : null}
      {v > 0 ? <path d={arc(0, v)} fill="none" stroke="var(--series-annuity)" strokeWidth="16" strokeLinecap="round" /> : null}
    </svg>
  );
}
