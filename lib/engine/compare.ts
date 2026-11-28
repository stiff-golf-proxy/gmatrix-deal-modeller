/** Side-by-side comparison helpers (§6). */

import type { ScenarioResult } from './types';

export interface Comparable {
  id: string;
  name: string;
  result: ScenarioResult;
}

export interface ComparisonSummary {
  bestNpvId: string | null;
  lowestPeakCashId: string | null;
  highestMarginId: string | null;
  shortestPaybackId: string | null;
}

function pick<T>(items: T[], score: (t: T) => number | null, better: (a: number, b: number) => boolean): T | null {
  let best: T | null = null;
  let bestScore: number | null = null;
  for (const item of items) {
    const s = score(item);
    if (s === null || !Number.isFinite(s)) continue;
    if (bestScore === null || better(s, bestScore)) {
      best = item;
      bestScore = s;
    }
  }
  return best;
}

export function compareScenarios(items: Comparable[]): ComparisonSummary {
  const live = items.filter((i) => i.result.units > 0);
  return {
    bestNpvId: pick(live, (i) => i.result.npv, (a, b) => a > b + 1e-6)?.id ?? null,
    lowestPeakCashId: pick(live, (i) => i.result.peakCashRequirement, (a, b) => a < b - 1e-6)?.id ?? null,
    highestMarginId: pick(live, (i) => i.result.grossMargin.total, (a, b) => a > b + 1e-9)?.id ?? null,
    shortestPaybackId: pick(live, (i) => i.result.paybackMonth, (a, b) => a < b)?.id ?? null,
  };
}
