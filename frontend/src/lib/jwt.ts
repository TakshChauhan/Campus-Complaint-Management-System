/**
 * Reads claims of the CCMS access token so the UI can end the session when it
 * expires and tell which account a token belongs to. This is NOT verification —
 * the backend verifies every token; the client only uses `exp` to avoid showing
 * a session that is already dead, and `sub` to notice that another tab signed in
 * as a different account.
 */
function readPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as unknown;
    return payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function readTokenExpiry(token: string): number | null {
  const exp = readPayload(token)?.exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

/** The token's `sub` (the CCMS user id) as a string, or null when unreadable. */
export function readTokenSubject(token: string): string | null {
  const sub = readPayload(token)?.sub;
  if (typeof sub === 'string' && sub) return sub;
  if (typeof sub === 'number') return String(sub);
  return null;
}

export function isTokenExpired(token: string, now: number = Date.now()): boolean {
  const expiry = readTokenExpiry(token);
  return expiry !== null && expiry <= now;
}
