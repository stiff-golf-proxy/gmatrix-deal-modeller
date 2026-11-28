/**
 * Display formatting. ZAR as "R 1 234 567" — space-grouped thousands (non-breaking, so a figure
 * never wraps), true minus sign. Rounding happens here and only here.
 */

const NBSP = ' ';
const MINUS = '−';

function group(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

export function formatNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.abs(value).toFixed(decimals);
  const [i, d] = rounded.split('.');
  const isZero = Number(rounded) === 0;
  const sign = value < 0 && !isZero ? MINUS : '';
  return sign + group(i!) + (d ? `.${d}` : '');
}

export function formatRand(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  const body = formatNumber(Math.abs(value), decimals);
  const isZero = Number(Math.abs(value).toFixed(decimals)) === 0;
  return `${value < 0 && !isZero ? MINUS : ''}R${NBSP}${body}`;
}

/** Compact rand for chart axes and cards: R 1.2m, R 340k. */
export function formatRandCompact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? MINUS : '';
  if (abs >= 1_000_000) return `${sign}R${NBSP}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}m`;
  if (abs >= 1_000) return `${sign}R${NBSP}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
  return `${sign}R${NBSP}${abs.toFixed(0)}`;
}

/** Fraction → "24.5%". null → "n/a". */
export function formatPercent(fraction: number | null | undefined, decimals = 1): string {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return 'n/a';
  return `${formatNumber(fraction * 100, decimals)}%`;
}

export function formatMonths(m: number | null | undefined): string {
  if (m === null || m === undefined) return 'Not within term';
  if (m === 0) return 'Immediate';
  return m === 1 ? '1 month' : `${m} months`;
}
