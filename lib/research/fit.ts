/** Reseller candidate fit: four fixed 0–10 fields set by a person, combined in code. */

export const FIT_FIELDS = ['fitSectors', 'fitInstall', 'fitFinance', 'fitNetwork'] as const;
export type FitField = (typeof FIT_FIELDS)[number];
export const FIT_LABEL: Record<FitField, string> = {
  fitSectors: 'Serves utilities, telecoms or rail',
  fitInstall: 'Technical installation capability',
  fitFinance: 'Size and strength to pay upfront',
  fitNetwork: 'Sigfox / LoRaWAN experience',
};
/** Equal by default; editable in the Markets settings (Setting "research"). Percent, totalling 100. */
export type FitWeights = Record<FitField, number>;
export const DEFAULT_FIT_WEIGHTS: FitWeights = { fitSectors: 25, fitInstall: 25, fitFinance: 25, fitNetwork: 25 };

export function validateFitWeights(w: FitWeights): string | null {
  for (const f of FIT_FIELDS) if (!Number.isFinite(w[f]) || w[f] < 0 || w[f] > 100) return `${FIT_LABEL[f]} must be between 0 and 100%.`;
  const total = FIT_FIELDS.reduce((t, f) => t + w[f], 0);
  return Math.abs(total - 100) > 1e-6 ? `Fit weights must total 100% (now ${Math.round(total * 10) / 10}%).` : null;
}

/** Null until every field is scored. */
export function fitScore(c: Record<FitField, number | null>, w: FitWeights = DEFAULT_FIT_WEIGHTS): number | null {
  if (validateFitWeights(w)) return null;
  let t = 0;
  for (const f of FIT_FIELDS) {
    const v = c[f];
    if (v === null || v === undefined || !Number.isFinite(v) || v < 0 || v > 10) return null;
    t += v * (w[f] / 100);
  }
  return Math.round(t * 100) / 100;
}
