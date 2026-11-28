import { createHmac } from 'node:crypto';
import { safeEqual } from '@/lib/crypto';

/**
 * Webhook signature check. Assumed scheme (to confirm against DraftSmith's docs at step 9):
 * header `x-draftsmith-signature: t=<unix>,v1=<hex hmac-sha256 of "<t>.<raw body>">`,
 * rejecting timestamps older than 5 minutes to stop replays.
 */
export function verifyWebhookSignature(rawBody: string, header: string | null, secret: string, nowMs = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]));
  const t = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isFinite(t) || !sig) return false;
  if (Math.abs(nowMs / 1000 - t) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  return safeEqual(expected, sig);
}

export function signWebhook(rawBody: string, secret: string, t = Math.floor(Date.now() / 1000)): string {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex')}`;
}
