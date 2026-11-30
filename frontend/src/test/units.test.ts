import { describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  apiUrl,
  getStoredToken,
  normalizeApiBase,
  removeStoredTokenIf,
  setSessionToken,
  setStoredToken,
  StaleSessionError,
  storeToken,
  TOKEN_LOCK_NAME,
  withTokenLock,
  UNAUTHORIZED_EVENT,
  UnauthorizedDetail,
} from '../api/client';
import { isSafeInternalPath, matchPath } from '../lib/router';
import { generatePkceChallenge, generatePkceVerifier } from '../utils/crypto';
import { homePathForRole, isTrustedGoogleMessage } from '../context/AuthContext';
import { isTokenExpired, readTokenExpiry } from '../lib/jwt';
import { makeToken, mockApi } from './mockApi';

describe('API base URL handling', () => {
  it('never duplicates /api/v1', () => {
    expect(normalizeApiBase('http://localhost:8000')).toBe('http://localhost:8000');
    expect(normalizeApiBase('http://localhost:8000/')).toBe('http://localhost:8000');
    expect(normalizeApiBase('http://localhost:8000/api/v1')).toBe('http://localhost:8000');
    expect(normalizeApiBase('https://api.example.edu/api/v1/')).toBe('https://api.example.edu');
    expect(normalizeApiBase('')).toBe('http://localhost:8000');
    expect(normalizeApiBase(undefined)).toBe('http://localhost:8000');
  });

  it('builds versioned and root URLs', () => {
    expect(apiUrl('/complaints')).toMatch(/\/api\/v1\/complaints$/);
    expect(apiUrl('/health', { versioned: false })).toMatch(/[^1]\/health$/);
    expect(apiUrl('/complaints')).not.toContain('/api/v1/api/v1');
  });
});

describe('401 handling', () => {
  it('broadcasts session end only for requests that carried a token', async () => {
    mockApi({ 'POST /api/v1/auth/login': () => ({ status: 401, body: { detail: 'Invalid email or password.' } }) });
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);

    await expect(apiRequest('/auth/login', { method: 'POST', body: {}, auth: false })).rejects.toMatchObject({ status: 401 });
    expect(listener).not.toHaveBeenCalled();

    // CCMS-01/02: the request carries this tab's bound session token, and the
    // event names that token. The client never clears storage itself: AuthContext
    // decides, so a late 401 cannot delete a newer session's token.
    const api = mockApi({ 'GET /api/v1/users/me': () => ({ status: 401, body: { detail: 'expired' } }) });
    const token = makeToken();
    setStoredToken(token);
    setSessionToken(token);
    await expect(apiRequest('/users/me')).rejects.toMatchObject({ status: 401 });
    expect(api.calls[0].headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent<UnauthorizedDetail>).detail.token).toBe(token);
    expect(getStoredToken()).toBe(token);
    setSessionToken(null);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it('sends the tab-bound token, never whatever another tab stored later', async () => {
    const api = mockApi({ 'GET /api/v1/users/me': () => ({ body: {} }) });
    const mine = makeToken();
    const otherTabs = makeToken(7200);
    setSessionToken(mine);
    setStoredToken(otherTabs); // another tab signed in as someone else
    await apiRequest('/users/me');
    expect(api.calls[0].headers.get('Authorization')).toBe(`Bearer ${mine}`);
    await apiRequest('/users/me', { token: otherTabs }); // explicit verification of a candidate token
    expect(api.calls[1].headers.get('Authorization')).toBe(`Bearer ${otherTabs}`);
    setSessionToken(null);
    await apiRequest('/users/me');
    expect(api.calls[2].headers.get('Authorization')).toBeNull();
  });

  it('discards a successful response that arrives after this tab switched to another account', async () => {
    const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
    const tok = (sub: string, n: number) => `${enc({ alg: 'HS256' })}.${enc({ sub, exp: Math.floor(Date.now() / 1000) + 3600, n })}.s`;
    const a1 = tok('11', 1);
    const a2 = tok('11', 2); // same user, newer token
    const b = tok('12', 3);
    let release!: () => void;
    const api = mockApi({ 'GET /api/v1/complaints/mine': () => ({ body: [{ id: 1, title: 'A secret' }] }) });
    const original = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation(async (input, init) => {
      await new Promise<void>((r) => (release = r));
      return original(input, init);
    });

    // 1. Switched to another account while in flight -> discarded.
    setSessionToken(a1);
    let pending = apiRequest('/complaints/mine');
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    setSessionToken(b);
    release();
    await expect(pending).rejects.toBeInstanceOf(StaleSessionError);

    // 2. Same account signed in again (newer token, same sub) -> kept.
    setSessionToken(a1);
    pending = apiRequest('/complaints/mine');
    await vi.waitFor(() => expect(api.fetchMock).toHaveBeenCalledTimes(2));
    setSessionToken(a2);
    release();
    await expect(pending).resolves.toMatchObject({ status: 200 });

    // 3. Switch or sign-out in progress (no session token) -> discarded.
    setSessionToken(a1);
    pending = apiRequest('/complaints/mine');
    await vi.waitFor(() => expect(api.fetchMock).toHaveBeenCalledTimes(3));
    setSessionToken(null);
    release();
    await expect(pending).rejects.toBeInstanceOf(StaleSessionError);
    setSessionToken(null);
  });

  it('refuses (does not send) authenticated requests while an account switch is being verified', async () => {
    const api = mockApi({ 'POST /api/v1/complaints': () => ({ status: 201, body: {} }), 'GET /api/v1/departments': () => ({ body: [] }) });
    setSessionToken(null, { suspended: true });
    await expect(apiRequest('/complaints', { method: 'POST', body: { title: 'x' } })).rejects.toBeInstanceOf(StaleSessionError);
    expect(api.calls).toHaveLength(0); // nothing reached the network
    setSessionToken(null); // plain anonymous tab: requests still go out (without a token), as before
    await apiRequest('/departments');
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0].headers.get('Authorization')).toBeNull();
  });

  it('removes the stored token only when it is still the expected one', async () => {
    const a = makeToken();
    const b = makeToken(7200);
    setStoredToken(b);
    expect(await removeStoredTokenIf(a)).toBe(false);
    expect(getStoredToken()).toBe(b);
    expect(await removeStoredTokenIf(b)).toBe(true);
    expect(getStoredToken()).toBeNull();
  });

  it('serialises token writes and conditional removals through one exclusive Web Lock', async () => {
    // A FIFO, exclusive fake of navigator.locks shared by "two tabs" (one realm here).
    const queue: Array<() => void> = [];
    let busy = false;
    const pump = () => {
      if (busy || queue.length === 0) return;
      busy = true;
      queue.shift()!();
    };
    const request = vi.fn((name: string, opts: { mode: string }, cb: () => unknown) =>
      new Promise((resolve) => {
        queue.push(() => {
          setTimeout(() => {
            const out = cb();
            busy = false;
            resolve(out);
            pump();
          }, 0);
        });
        pump();
      }),
    );
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    try {
      const oldA = makeToken();
      const newB = makeToken(7200);
      setStoredToken(oldA);
      // Tab B stores its new token; tab A's late cleanup of its own old token is queued behind it.
      const write = storeToken(newB);
      const removal = removeStoredTokenIf(oldA);
      await Promise.all([write, removal]);
      expect(await removal).toBe(false); // A saw B's token inside the lock and left it alone
      expect(getStoredToken()).toBe(newB);
      expect(request).toHaveBeenCalledTimes(2);
      for (const call of request.mock.calls) {
        expect(call[0]).toBe(TOKEN_LOCK_NAME);
        expect(call[1]).toEqual({ mode: 'exclusive' });
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('Web Locks fallback', () => {
    const withLocks = async (locks: unknown, body: () => Promise<void>) => {
      vi.stubGlobal('navigator', { ...navigator, locks });
      try {
        await body();
      } finally {
        vi.unstubAllGlobals();
      }
    };

    it('no navigator.locks: token writes and conditional removals still work (run directly)', async () => {
      await withLocks(undefined, async () => {
        const a = makeToken();
        const b = makeToken(7200);
        await storeToken(a);
        expect(getStoredToken()).toBe(a);
        await storeToken(b);
        expect(await removeStoredTokenIf(a)).toBe(false); // a stale tab cannot delete the newer token
        expect(getStoredToken()).toBe(b);
        expect(await removeStoredTokenIf(b)).toBe(true);
        expect(getStoredToken()).toBeNull();
      });
    });

    it('lock request rejects before running (e.g. SecurityError): the write still happens, once', async () => {
      const request = vi.fn(() => Promise.reject(new DOMException('denied', 'SecurityError')));
      await withLocks({ request }, async () => {
        const t = makeToken();
        await expect(storeToken(t)).resolves.toBeUndefined();
        expect(getStoredToken()).toBe(t);
        expect(await removeStoredTokenIf(t)).toBe(true);
        expect(getStoredToken()).toBeNull();
        expect(request).toHaveBeenCalledTimes(2);
      });
    });

    it('lock request throws synchronously: falls back to running directly', async () => {
      const request = vi.fn(() => {
        throw new TypeError('locks unavailable');
      });
      await withLocks({ request }, async () => {
        const t = makeToken();
        await storeToken(t);
        expect(getStoredToken()).toBe(t);
      });
    });

    it('an error thrown by the operation inside the lock is passed on, not retried', async () => {
      const request = vi.fn((_n: string, _o: unknown, cb: () => unknown) => Promise.resolve().then(cb));
      await withLocks({ request }, async () => {
        const op = vi.fn(() => {
          throw new Error('boom');
        });
        await expect(withTokenLock(op)).rejects.toThrow('boom');
        expect(op).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('turns network failures into a readable error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(apiRequest('/departments')).rejects.toMatchObject({ status: 0, message: expect.stringContaining("Can't reach") });
  });
});

describe('router safety', () => {
  it('accepts only internal paths', () => {
    expect(isSafeInternalPath('/complaints?page=2')).toBe(true);
    expect(isSafeInternalPath('//evil.example')).toBe(false);
    expect(isSafeInternalPath('/\\evil.example')).toBe(false);
    expect(isSafeInternalPath('https://evil.example')).toBe(false);
    expect(isSafeInternalPath('javascript:alert(1)')).toBe(false);
    expect(isSafeInternalPath(42)).toBe(false);
  });

  it('matches params', () => {
    expect(matchPath('/complaints/:id', '/complaints/12')).toEqual({ id: '12' });
    expect(matchPath('/complaints/:id', '/complaints')).toBeNull();
    expect(matchPath('/complaints', '/complaints/')).toEqual({});
  });
});

describe('PKCE', () => {
  it('matches the RFC 7636 S256 test vector', async () => {
    await expect(generatePkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).resolves.toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('generates distinct base64url verifiers of RFC length', () => {
    const a = generatePkceVerifier();
    const b = generatePkceVerifier();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
  });
});

describe('Google popup message validation', () => {
  const popup = {} as Window;
  const api = 'http://localhost:8000';
  const app = 'http://localhost:5173';
  const ok = { type: 'CCMS_GOOGLE_AUTH_SUCCESS', ticket: 't' };

  it('accepts the popup message from the API origin', () => {
    expect(isTrustedGoogleMessage({ origin: api, source: popup, data: ok }, popup, api, app)).toBe(true);
  });
  it('rejects other origins', () => {
    expect(isTrustedGoogleMessage({ origin: 'https://evil.example', source: popup, data: ok }, popup, api, app)).toBe(false);
  });
  it('rejects other windows', () => {
    expect(isTrustedGoogleMessage({ origin: api, source: {} as Window, data: ok }, popup, api, app)).toBe(false);
  });
  it('rejects unknown message types', () => {
    expect(isTrustedGoogleMessage({ origin: api, source: popup, data: { type: 'x' } }, popup, api, app)).toBe(false);
  });
});

describe('roles and tokens', () => {
  it('maps each role to its home page', () => {
    expect(homePathForRole('student')).toBe('/dashboard');
    expect(homePathForRole('staff')).toBe('/staff');
    expect(homePathForRole('admin')).toBe('/admin');
  });

  it('reads exp and detects expiry', () => {
    const live = makeToken(600);
    expect(readTokenExpiry(live)).toBeGreaterThan(Date.now());
    expect(isTokenExpired(live)).toBe(false);
    expect(isTokenExpired(makeToken(-10))).toBe(true);
    expect(readTokenExpiry('not-a-jwt')).toBeNull();
  });
});

describe('post-login destination', () => {
  it('returns to an allowed page and ignores pages the role cannot open', async () => {
    const { postLoginPath } = await import('../lib/access');
    expect(postLoginPath('/complaints?page=2', 'student', '/dashboard')).toBe('/complaints?page=2');
    expect(postLoginPath('/dashboard', 'staff', '/staff')).toBe('/staff');
    expect(postLoginPath('/profile', 'admin', '/admin')).toBe('/profile');
    expect(postLoginPath('//evil.example', 'student', '/dashboard')).toBe('/dashboard');
    expect(postLoginPath('/login', 'student', '/dashboard')).toBe('/dashboard');
  });
});
