import type { Status, StreamGroup } from './schema';

export const GROUP_LABEL: Record<StreamGroup, string> = {
  DEVELOPMENT: 'Development',
  HARDWARE: 'Hardware sold',
  RENTAL: 'Rental book',
  RECURRING: 'Per-unit services',
  FIXED: 'Fixed fees',
};

/** Theme tokens, so charts follow light and dark mode. Hardware keeps G Matrix orange, recurring the accent. */
export const GROUP_COLOUR: Record<StreamGroup, string> = {
  DEVELOPMENT: 'var(--series-4)',
  HARDWARE: 'var(--series-hardware)',
  RENTAL: 'var(--series-3)',
  RECURRING: 'var(--series-annuity)',
  FIXED: 'var(--series-5)',
};

export const STATUS_LABEL: Record<Status, string> = { CONFIRMED: 'Confirmed', ASSUMED: 'Assumed', TBC: 'To be confirmed' };
export const STATUS_TONE: Record<Status, 'positive' | 'caution' | 'negative'> = { CONFIRMED: 'positive', ASSUMED: 'caution', TBC: 'negative' };

export const STREAM_TYPE_LABEL = {
  PROJECT: 'Project',
  UNIT_SALE: 'Units sold',
  UNIT_RENTAL: 'Units rented',
  UNIT_RECURRING: 'Per-unit service',
  FIXED_RECURRING: 'Fixed monthly fee',
} as const;

/** Month n of the programme as "M12 · Dec 2027" when a start date is known. */
export function monthLabel(m: number, start?: Date | null): string {
  if (!start) return `M${m}`;
  const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + m - 1, 1));
  return `M${m} · ${d.toLocaleDateString('en-ZA', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`;
}
