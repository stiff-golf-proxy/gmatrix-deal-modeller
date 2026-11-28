import { HttpDraftSmithClient } from './http';
import { MockDraftSmithClient } from './mock';
import type { DraftSmithClient } from './types';

export * from './types';

let instance: DraftSmithClient | null = null;

export const draftsmithMode = () => (process.env.DRAFTSMITH_MODE === 'live' ? 'live' : 'mock');

/** DRAFTSMITH_MODE=mock (default) or live (needs DRAFTSMITH_BASE_URL and DRAFTSMITH_API_KEY). */
export function draftsmith(): DraftSmithClient {
  if (instance) return instance;
  if (draftsmithMode() === 'live') {
    const base = process.env.DRAFTSMITH_BASE_URL;
    const key = process.env.DRAFTSMITH_API_KEY;
    if (!base || !key) throw new Error('DRAFTSMITH_BASE_URL and DRAFTSMITH_API_KEY must be set for live mode.');
    instance = new HttpDraftSmithClient(base, key);
  } else {
    instance = new MockDraftSmithClient();
  }
  return instance;
}

/** Retry with exponential backoff (0.5s, 1s, 2s…) on network errors, 429 and 5xx. Never on 4xx. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 4, baseMs = 500): Promise<{ value: T; attempts: number }> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return { value: await fn(), attempts: i + 1 };
    } catch (e) {
      last = e;
      const status = (e as { status?: number }).status;
      if (status && status < 500 && status !== 429) break;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, baseMs * 2 ** i));
    }
  }
  throw last;
}
