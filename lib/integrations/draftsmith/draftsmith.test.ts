import { describe, expect, it } from 'vitest';
import { MockDraftSmithClient } from './mock';
import { signWebhook, verifyWebhookSignature } from './webhook';

describe('DraftSmith mock', () => {
  it('exposes a library of 10+ templates with field schemas', async () => {
    const t = await new MockDraftSmithClient().listTemplates();
    expect(t.length).toBeGreaterThanOrEqual(10);
    expect(t.every((x) => x.fields.length > 0)).toBe(true);
  });
  it('is idempotent on the idempotency key', async () => {
    const c = new MockDraftSmithClient();
    const req = { templateId: 'tpl_rental', packReference: 'GM-1', idempotencyKey: 'd1:1:tpl_rental', externalReference: { dealId: 'd1', dealVersion: 1 }, fields: {}, legalReviewItems: [] };
    const a = await c.createContract(req);
    const b = await c.createContract(req);
    expect(b.contractId).toBe(a.contractId);
  });
});

describe('webhook signatures', () => {
  const secret = 'whsec_test';
  const body = JSON.stringify({ id: 'evt_1', event: 'contract.signed' });
  it('accepts a valid signature', () => {
    expect(verifyWebhookSignature(body, signWebhook(body, secret), secret)).toBe(true);
  });
  it('rejects tampering, wrong secret, missing header and replays', () => {
    const header = signWebhook(body, secret);
    expect(verifyWebhookSignature(body + ' ', header, secret)).toBe(false);
    expect(verifyWebhookSignature(body, header, 'other')).toBe(false);
    expect(verifyWebhookSignature(body, null, secret)).toBe(false);
    const old = signWebhook(body, secret, Math.floor(Date.now() / 1000) - 3600);
    expect(verifyWebhookSignature(body, old, secret)).toBe(false);
  });
});
