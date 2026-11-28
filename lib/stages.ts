import type { DealStage } from '@prisma/client';

export const STAGE_LABEL: Record<DealStage, string> = {
  LEAD: 'Lead',
  QUALIFIED: 'Qualified',
  MODELLING: 'Modelling',
  PROPOSED: 'Proposed',
  NEGOTIATION: 'Negotiation',
  AWAITING_APPROVAL: 'Awaiting approval',
  APPROVED: 'Approved',
  SENT_TO_DRAFTSMITH: 'Sent to DraftSmith',
  SIGNED: 'Signed',
  LOST: 'Lost',
  LAPSED: 'Lapsed',
};

export function stageTone(stage: DealStage): 'positive' | 'negative' | 'caution' | 'neutral' {
  if (stage === 'SIGNED') return 'positive';
  if (stage === 'LOST' || stage === 'LAPSED') return 'negative';
  if (stage === 'AWAITING_APPROVAL') return 'caution';
  return 'neutral';
}

export const SCENARIO_LABEL = { SALE: 'Sale', RENTAL: 'Rental', CUSTOM: 'Custom' } as const;
