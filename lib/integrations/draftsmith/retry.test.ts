import { describe, expect, it } from 'vitest';
import { withRetry } from './index';

describe('withRetry', () => {
  it('retries server errors then succeeds', async () => {
    let n = 0;
    const r = await withRetry(async () => {
      n++;
      if (n < 3) throw Object.assign(new Error('boom'), { status: 503 });
      return 'ok';
    }, 4, 1);
    expect(r).toEqual({ value: 'ok', attempts: 3 });
  });
  it('does not retry a 4xx', async () => {
    let n = 0;
    await expect(withRetry(async () => { n++; throw Object.assign(new Error('bad'), { status: 422 }); }, 4, 1)).rejects.toThrow('bad');
    expect(n).toBe(1);
  });
});
