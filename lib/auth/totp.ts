import { Secret, TOTP } from 'otpauth';
import QRCode from 'qrcode';

const ISSUER = 'G Matrix';

function totpFor(secretBase32: string, label: string) {
  return new TOTP({ issuer: ISSUER, label, algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secretBase32) });
}

export function newTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

export async function totpEnrolment(secretBase32: string, email: string) {
  const uri = totpFor(secretBase32, email).toString();
  return { uri, qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
}

/** Accepts the current code and one step either side for clock drift. */
/** The 30-second time step a valid code belongs to (for replay protection), or null if invalid. */
export function totpStep(secretBase32: string, code: string, email = 'user', now = Date.now()): number | null {
  const clean = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const delta = totpFor(secretBase32, email).validate({ token: clean, window: 1, timestamp: now });
  return delta === null ? null : Math.floor(now / 30_000) + delta;
}

export function verifyTotp(secretBase32: string, code: string, email = 'user'): boolean {
  const clean = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  return totpFor(secretBase32, email).validate({ token: clean, window: 1 }) !== null;
}
