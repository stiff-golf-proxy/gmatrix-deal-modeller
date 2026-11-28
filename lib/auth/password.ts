import { hash, verify } from '@node-rs/argon2';
import { createHash } from 'node:crypto';
import { COMMON_PASSWORDS } from './common-passwords';

// OWASP-recommended Argon2id parameters (19 MiB, t=2, p=1).
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1, algorithm: 2 /* Argon2id */ } as const;

export const MIN_PASSWORD_LENGTH = 12;

export const hashPassword = (plain: string) => hash(plain, OPTIONS);

export async function verifyPassword(hashStr: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashStr, plain);
  } catch {
    return false;
  }
}

/** A dummy hash so a login for an unknown email costs the same time as a real one. */
let dummy: Promise<string> | null = null;
export async function burnVerify(plain: string) {
  dummy ??= hashPassword('timing-equaliser-not-a-real-password');
  await verifyPassword(await dummy, plain);
}

/**
 * Plain-language password policy. Returns null when acceptable.
 * Breached-password check uses the Have I Been Pwned k-anonymity range API when
 * PASSWORD_BREACH_CHECK=hibp (only the first 5 hex chars of the SHA-1 leave the server).
 */
export async function passwordProblem(plain: string, context: { email?: string; name?: string } = {}): Promise<string | null> {
  if (plain.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (plain.length > 256) return 'That password is too long.';
  const lower = plain.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(plain)) return 'That password is too common. Try a short phrase of unrelated words.';
  const emailLocal = context.email?.split('@')[0]?.toLowerCase();
  if (emailLocal && emailLocal.length >= 4 && lower.includes(emailLocal)) return 'Don’t include your email address in your password.';
  if (/gmatrix|g-matrix|password/i.test(plain) && plain.length < 20) return 'Avoid the company name or the word “password”.';
  if (process.env.PASSWORD_BREACH_CHECK === 'hibp') {
    try {
      const sha1 = createHash('sha1').update(plain).digest('hex').toUpperCase();
      const res = await fetch(`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const suffix = sha1.slice(5);
        const hit = (await res.text()).split('\n').some((line) => line.startsWith(suffix) && !line.endsWith(':0'));
        if (hit) return 'That password has appeared in a data breach. Please choose another.';
      }
    } catch {
      // Breach service unavailable: fall back to the local list rather than blocking the user.
    }
  }
  return null;
}
