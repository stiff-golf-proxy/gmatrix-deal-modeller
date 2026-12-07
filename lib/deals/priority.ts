/**
 * What makes a deal need attention in the deal list, and how deals are ranked. Pure, so the list,
 * its summary strip and the tests agree.
 */

export const STAGE_ORDER = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH', 'SIGNED'] as const;
const OPEN = new Set<string>(STAGE_ORDER.slice(0, -1));

export interface PriorityInput {
  stage: string;
  tcv: number;
  weighted: number;
  closeDate: string | null;
  closePast: boolean;
  nextAction: string | null;
  overdue: boolean;
  daysInStage: number;
  stalled: boolean;
  costConfirmed: number | null;
  structure: string;
  updated: string;
}

export type FlagTone = 'negative' | 'caution';
export interface Flag {
  key: 'overdue' | 'closePast' | 'noAction' | 'stalled' | 'unpriced' | 'costs';
  label: string;
  tone: FlagTone;
}

export const isOpen = (stage: string) => OPEN.has(stage);

/** Step of the sales process, 1 (Lead) to 9 (Signed); 0 for Lost or Lapsed. */
export const stageStep = (stage: string) => STAGE_ORDER.indexOf(stage as (typeof STAGE_ORDER)[number]) + 1;

/** Flags for an open deal, most urgent first. Closed deals have none. */
export function flagsFor(d: PriorityInput): Flag[] {
  if (!isOpen(d.stage)) return [];
  const f: Flag[] = [];
  if (d.overdue) f.push({ key: 'overdue', label: 'Next action overdue', tone: 'negative' });
  if (d.closePast) f.push({ key: 'closePast', label: 'Close date passed', tone: 'negative' });
  if (!d.nextAction) f.push({ key: 'noAction', label: 'No next action', tone: 'caution' });
  if (d.stalled) f.push({ key: 'stalled', label: `${d.daysInStage} days in stage`, tone: 'caution' });
  if (d.tcv <= 0) f.push({ key: 'unpriced', label: 'No value yet', tone: 'caution' });
  if (d.costConfirmed !== null && d.costConfirmed < 0.5) f.push({ key: 'costs', label: 'Costs mostly unconfirmed', tone: 'caution' });
  return f;
}

/** A deal needs attention when anything urgent is flagged (not just missing a value). */
export const needsAttention = (d: PriorityInput) => flagsFor(d).some((f) => f.key === 'overdue' || f.key === 'closePast' || f.key === 'noAction' || f.key === 'stalled');

export type SortKey = 'priority' | 'closing' | 'value' | 'updated' | 'customer';

/** Priority: open deals first, by weighted value (value × stage probability), then the most recently touched. */
export function comparePriority(a: PriorityInput, b: PriorityInput): number {
  const open = Number(isOpen(b.stage)) - Number(isOpen(a.stage));
  if (open) return open;
  return b.weighted - a.weighted || b.updated.localeCompare(a.updated);
}

/** Closing soonest: dated deals first by close date, undated last. */
export function compareClosing(a: PriorityInput, b: PriorityInput): number {
  if (a.closeDate && b.closeDate) return a.closeDate.localeCompare(b.closeDate);
  if (a.closeDate) return -1;
  if (b.closeDate) return 1;
  return comparePriority(a, b);
}
