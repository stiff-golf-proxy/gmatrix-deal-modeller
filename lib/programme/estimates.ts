import type { ProgrammeResult } from './engine';

/**
 * What a programme contributes to the Pipeline and Portfolio, which read a deal's quick estimates
 * when it has no Sale / Rental scenario: units, once-off value (development + hardware sold) and
 * monthly recurring revenue at its peak (rent, per-unit services and fixed fees).
 */
export function pipelineEstimates(r: ProgrammeResult): { estUnits: number; estHardwareValue: number; estMrr: number } {
  const onceOff = r.streams.filter((s) => s.group === 'DEVELOPMENT' || s.group === 'HARDWARE').reduce((t, s) => t + s.revenue, 0);
  return { estUnits: Math.round(r.metrics.units), estHardwareValue: Math.round(onceOff * 100) / 100, estMrr: Math.round(r.metrics.peakMrr * 100) / 100 };
}
