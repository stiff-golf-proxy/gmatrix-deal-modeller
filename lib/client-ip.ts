/**
 * The client's IP as seen by Railway's edge. Railway sets X-Real-IP itself; the left-most
 * X-Forwarded-For entry is client-controlled, so only the right-most (added by the proxy) is used
 * as a fallback. Used for rate limiting and the audit log.
 */
export function clientIp(h: Headers): string | null {
  const real = h.get('x-real-ip')?.trim();
  if (real) return real;
  const hops = h.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean);
  return hops?.length ? hops[hops.length - 1]! : null;
}
