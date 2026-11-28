import { MockDraftSmithClient } from './mock';
import type { DraftSmithClient } from './types';

export * from './types';

let instance: DraftSmithClient | null = null;

/** DRAFTSMITH_MODE=mock (default) until the live client is built at step 9. */
export function draftsmith(): DraftSmithClient {
  if (instance) return instance;
  const mode = process.env.DRAFTSMITH_MODE ?? 'mock';
  if (mode !== 'mock') throw new Error('The live DraftSmith client is not built yet (build step 9). Set DRAFTSMITH_MODE=mock.');
  instance = new MockDraftSmithClient();
  return instance;
}
