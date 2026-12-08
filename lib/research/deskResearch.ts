/**
 * Desk research published at deploy (scripts/seed-market-research.ts): suggested scores and coverage
 * for the candidate countries, in the same shapes the in-app research runs produce. Scores stay
 * suggestions; a person accepts them.
 */
import { z } from 'zod';
import { countryScoresOutput, coverageOutput } from './schemas';

export const deskCountry = z.object({
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  factors: countryScoresOutput.shape.factors.refine((f) => f.length === 4, 'All four factors'),
  coverage: coverageOutput,
});
export const deskFile = z.object({ countries: z.array(deskCountry).min(1) });
export type DeskCountry = z.infer<typeof deskCountry>;

/** Marks the research runs written by scripts/seed-market-research.ts (also its idempotence check). */
export const DESK_RESEARCH_BY = 'Desk research (Claude Code)';
