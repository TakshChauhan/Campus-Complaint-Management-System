/**
 * CCMS-01 / CCMS-02: one browser profile, several tabs.
 *
 * A second tab is simulated the way the browser does it: it writes
 * localStorage, and THIS tab receives a `storage` event. The mock API resolves
 * the caller from the bearer token's `sub`, like the backend.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { getStoredToken, setStoredToken, TOKEN_KEY, UNAUTHORIZED_EVENT, UnauthorizedDetail } from '../api/client';
import { DEPARTMENTS, makeStaffScope, makeUser, mockApi, MockRequest } from './mockApi';
import type { UserSafeResponse } from '../types';

const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** Unsigned JWT-shaped token for user `sub` (only the client reads exp/sub). `n` makes tokens distinct. */
function tokenFor(sub: number, expSeconds = 3600, n = 0): string {
  const exp = Math.floor(Date.now() / 1000) + expSeconds;
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: String(sub), exp, iat: exp - 3600 - n })}.sig${n}`;
}

/**
 * A token with 1-2 s of real life left. JWT `exp` is whole seconds, so
 * `tokenFor(sub, 1)` could leave anywhere between 0 and 1 s, and a token that is
 * already (nearly) dead before the step under test made those tests flaky.
 */
function shortToken(sub: number, n = 0): string {
  const exp = Math.ceil(Date.now() / 1000) + 1;
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: String(sub), exp, iat: exp - 3600 - n })}.sig${n}`;
}

/** Resolve shortly after the token's exp has passed (not after a guessed fixed delay). */
function untilExpired(token: string): Promise<void> {
  const exp = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp as number;
  return new Promise((r) => setTimeout(r, Math.max(0, exp * 1000 - Date.now()) + 100));
}

const STUDENT_A = makeUser({ id: 11, name: 'Student Alpha', email: 'alpha@dau.ac.in' });
const STUDENT_B = makeUser({ id: 12, name: 'Student Beta', email: 'beta@dau.ac.in' });
const STAFF = makeUser({ id: 21, name: 'Warden One', email: 'warden@dau.ac.in', role: 'staff', department_id: 2 });
const ADMIN = makeUser({ id: 31, name: 'Admin One', email: 'admin@dau.ac.in', role: 'admin' });
const USERS: Record<string, UserSafeResponse> = { '11': STUDENT_A, '12': STUDENT_B, '21': STAFF, '31': ADMIN };

function bearerSub(req: MockRequest): string | null {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  try {
    return JSON.parse(atob(auth.replace('Bearer ', '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  } catch {
    return null;
  }
}

function whoAmI(req: MockRequest) {
  const u = USERS[bearerSub(req) ?? ''];
  return u ? { body: u } : { status: 401, body: { detail: 'Missing authentication credentials' } };
}

const shared = {
  'GET /api/v1/users/me': whoAmI,
  'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
  'GET /api/v1/complaints/mine': () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
};

/**
 * Hold GET /users/me for requests carrying `token` until `release()` is called.
 * Returns the release function and a flag telling whether the request arrived.
 */
function holdUsersMe(api: ReturnType<typeof mockApi>, token: string) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const state = { arrived: false };
  const original = api.fetchMock.getMockImplementation()!;
  api.fetchMock.mockImplementation(async (input, init) => {
    if (String(input).endsWith('/users/me') && new Headers(init?.headers).get('Authorization') === `Bearer ${token}`) {
      state.arrived = true;
      await gate;
    }
    return original(input, init);
  });
  return { release, state };
}

/** Records whether the app shell ever showed `name` (catches a brief wrong render). */
function watchShellName(name: string) {
  const seen = { value: false };
  const observer = new MutationObserver(() => {
    if (shellName() === name) seen.value = true;
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return { seen, stop: () => observer.disconnect() };
}

/** What another tab does when it signs in or out: write storage, then this tab gets `storage`. */
function otherTabWrites(token: string | null) {
  if (token === null) window.localStorage.removeItem(TOKEN_KEY);
  else window.localStorage.setItem(TOKEN_KEY, token);
  window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: token }));
}

function renderAt(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

/** Last element (the project targets ES2020, so no Array.prototype.at). */
const last = <T,>(items: T[]): T => items[items.length - 1];

const shellName = () => document.querySelector('.shell-user__name')?.textContent;

afterEach(() => vi.useRealTimers());

describe('CCMS-01: requests always carry the token of the account this tab shows', () => {
  it('XT-2: a complaint drafted by student A is sent with A’s token even after B signs in elsewhere, and the draft is then discarded', async () => {
    const api = mockApi({
      ...shared,
      'POST /api/v1/complaints': (req) => ({
        status: 201,
        body: { id: 900, ...(req.body as object), department_name: 'IT Services', created_by_id: Number(bearerSub(req)), status: 'submitted', created_at: '2026-11-29T05:00:00Z' },
      }),
    });
    const tokenA = tokenFor(11);
    const tokenB = tokenFor(12);
    setStoredToken(tokenA);
    const user = userEvent.setup();
    renderAt('/complaints/new');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));

    await user.type(await screen.findByLabelText(/complaint title/i), 'Projector broken');
    await user.type(screen.getByLabelText(/description/i, { selector: 'textarea' }), 'The projector in lab 3 shows no signal at all.');
    await user.selectOptions(await screen.findByLabelText(/^department/i, { selector: 'select' }), '2');

    // Another tab signs in as B; its storage event has not reached this tab yet.
    window.localStorage.setItem(TOKEN_KEY, tokenB);
    await user.click(screen.getByRole('button', { name: /submit complaint/i }));
    await screen.findByText(/complaint reference/i);
    const posts = api.callsTo('POST /api/v1/complaints');
    expect(posts).toHaveLength(1);
    expect(bearerSub(posts[0])).toBe('11'); // filed as A, the account on screen

    // Now the event arrives: this tab switches to B, visibly, with no old page state.
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: tokenB })));
    await waitFor(() => expect(shellName()).toBe('Student Beta'));
    expect(screen.getByText('Account changed in another tab')).toBeInTheDocument();
    expect(screen.queryByText(/complaint reference/i)).not.toBeInTheDocument();
    // The switch verified B's token explicitly before adopting it.
    expect(api.callsTo('GET /api/v1/users/me').map(bearerSub)).toEqual(['11', '12']);
  });

  it('XT-1: a staff tab never sends the admin token; it moves to the admin overview with a notice', async () => {
    const api = mockApi({
      ...shared,
      'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(2, []) }),
      'GET /api/v1/staff/complaints': () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
      'GET /api/v1/admin/metrics/summary': () => ({ status: 503, body: { detail: 'not needed' } }),
    });
    setStoredToken(tokenFor(21));
    const user = userEvent.setup();
    renderAt('/staff');
    await waitFor(() => expect(shellName()).toBe('Warden One'));

    // Admin signs in in another tab, but the event is delayed: staff UI requests still use the staff token.
    window.localStorage.setItem(TOKEN_KEY, tokenFor(31));
    await user.click((await screen.findAllByRole('button', { name: 'Refresh' }))[0]);
    await waitFor(() => expect(api.callsTo('GET /api/v1/staff/complaints').length).toBeGreaterThanOrEqual(2));

    act(() => window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: getStoredToken() })));
    await waitFor(() => expect(window.location.pathname).toBe('/admin'));
    await waitFor(() => expect(shellName()).toBe('Admin One'));
    expect(screen.getByText('Account changed in another tab')).toBeInTheDocument();

    for (const call of api.calls) {
      if (call.url.pathname.startsWith('/api/v1/staff/')) expect(bearerSub(call)).toBe('21');
      if (call.url.pathname.startsWith('/api/v1/admin/')) expect(bearerSub(call)).toBe('31');
    }
  });

  it('stale SUCCESS: student A’s complaint list answering after the switch never appears under student B', async () => {
    let releaseA!: () => void;
    const gateA = new Promise<void>((r) => (releaseA = r));
    let heldA = false;
    const api = mockApi({
      ...shared,
      'GET /api/v1/complaints/mine': (req) =>
        bearerSub(req) === '11'
          ? { body: [{ id: 501, title: 'Alpha private complaint', status: 'submitted', department_name: 'IT Services', created_at: '2026-11-29T05:00:00Z', is_public: false }], headers: { 'X-Total-Count': '1' } }
          : { body: [], headers: { 'X-Total-Count': '0' } },
    });
    const original = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation(async (input, init) => {
      const req = { headers: new Headers(init?.headers) } as MockRequest;
      const url = String(input);
      if (!heldA && url.includes('/complaints/mine') && bearerSub(req) === '11') {
        heldA = true;
        await gateA; // A's list request is slow
      }
      return original(input, init);
    });
    setStoredToken(tokenFor(11));
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    await waitFor(() => expect(heldA).toBe(true));

    act(() => otherTabWrites(tokenFor(12)));
    await waitFor(() => expect(shellName()).toBe('Student Beta'));
    await act(async () => {
      releaseA(); // A's successful (200) response finally arrives
      await gateA;
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(shellName()).toBe('Student Beta');
    expect(screen.queryByText('Alpha private complaint')).not.toBeInTheDocument();
    expect(api.callsTo('GET /api/v1/complaints/mine').map(bearerSub)).toContain('12');
  });

  it('complaint submitted at the moment of the switch: filed as A (the account on screen), confirmation never shown under B', async () => {
    let releasePost!: () => void;
    const gatePost = new Promise<void>((r) => (releasePost = r));
    const owners: (string | null)[] = [];
    const api = mockApi({
      ...shared,
      'POST /api/v1/complaints': (req) => {
        owners.push(bearerSub(req));
        return { status: 201, body: { id: 902, ...(req.body as object), department_name: 'IT Services', created_by_id: Number(bearerSub(req)), status: 'submitted', created_at: '2026-11-29T05:00:00Z' } };
      },
    });
    const original = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'POST' && String(input).endsWith('/api/v1/complaints')) await gatePost;
      return original(input, init);
    });
    setStoredToken(tokenFor(11));
    const user = userEvent.setup();
    renderAt('/complaints/new');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    await user.type(await screen.findByLabelText(/complaint title/i), 'Submitted mid-switch');
    await user.type(screen.getByLabelText(/description/i, { selector: 'textarea' }), 'Sent by student A exactly as B signs in elsewhere.');
    await user.selectOptions(await screen.findByLabelText(/^department/i, { selector: 'select' }), '2');

    await user.click(screen.getByRole('button', { name: /submit complaint/i })); // POST leaves with A's token...
    act(() => otherTabWrites(tokenFor(12))); // ...and B signs in before it returns
    await waitFor(() => expect(shellName()).toBe('Student Beta'));
    await act(async () => {
      releasePost();
      await gatePost;
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(owners).toEqual(['11']); // recorded under A, never B
    expect(screen.queryByText(/complaint reference/i)).not.toBeInTheDocument(); // A's confirmation not shown to B
    expect(screen.getByText('Account changed in another tab')).toBeInTheDocument();
  });

  it('same account signing in again elsewhere: the replacement is verified with the server, then adopted without leaving the page', async () => {
    const api = mockApi(shared);
    const first = tokenFor(11, 3600, 1);
    const second = tokenFor(11, 7200, 2);
    setStoredToken(first);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    const before = api.callsTo('GET /api/v1/users/me').length;

    act(() => otherTabWrites(second));
    await waitFor(() => expect(api.callsTo('GET /api/v1/users/me')).toHaveLength(before + 1));
    const check = last(api.callsTo('GET /api/v1/users/me'));
    expect(check.headers.get('Authorization')).toBe(`Bearer ${second}`); // Fix 3: verified, not just decoded
    expect(shellName()).toBe('Student Alpha');
    expect(screen.queryByText('Account changed in another tab')).not.toBeInTheDocument();
    expect(screen.queryByText(/checking your session/i)).not.toBeInTheDocument(); // page never unmounted

    // Later requests use the verified replacement.
    await act(async () => {
      await (await import('../api/client')).apiRequest('/users/me');
    });
    expect(last(api.callsTo('GET /api/v1/users/me')).headers.get('Authorization')).toBe(`Bearer ${second}`);
  });

  it('same account: an invalid replacement token is removed and every tab signs out', async () => {
    const first = tokenFor(11, 3600, 1);
    const forged = tokenFor(11, 7200, 9); // claims user 11, rejected by the server
    mockApi({
      ...shared,
      'GET /api/v1/users/me': (req) =>
        req.headers.get('Authorization') === `Bearer ${forged}` ? { status: 401, body: { detail: 'invalid' } } : whoAmI(req),
    });
    setStoredToken(first);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    act(() => otherTabWrites(forged));
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(getStoredToken()).toBeNull();
    expect(screen.getByText('Your session has expired. Sign in again to continue.')).toBeInTheDocument();
  });

  it('same account: if the replacement cannot be verified (network), this tab keeps its current token', async () => {
    const first = tokenFor(11, 3600, 1);
    const second = tokenFor(11, 7200, 2);
    const api = mockApi(shared);
    const original = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation(async (input, init) => {
      if (new Headers(init?.headers).get('Authorization') === `Bearer ${second}`) throw new TypeError('Failed to fetch');
      return original(input, init);
    });
    setStoredToken(first);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    act(() => otherTabWrites(second));
    await new Promise((r) => setTimeout(r, 50));
    expect(shellName()).toBe('Student Alpha');
    expect(getStoredToken()).toBe(second); // never deleted on a network error
    await act(async () => {
      await (await import('../api/client')).apiRequest('/users/me');
    });
    expect(last(api.callsTo('GET /api/v1/users/me')).headers.get('Authorization')).toBe(`Bearer ${first}`);
  });

  it('a tab sitting on the sign-in page follows a sign-in made in another tab', async () => {
    mockApi(shared);
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    act(() => otherTabWrites(tokenFor(12)));
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
    expect(shellName()).toBe('Student Beta');
    expect(screen.queryByText('Account changed in another tab')).not.toBeInTheDocument();
  });

  it('refresh restores the account most recently signed in on this browser', async () => {
    mockApi(shared);
    setStoredToken(tokenFor(11));
    const first = renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    act(() => otherTabWrites(tokenFor(12)));
    await waitFor(() => expect(shellName()).toBe('Student Beta'));
    first.unmount();

    renderAt('/dashboard'); // reload
    await waitFor(() => expect(shellName()).toBe('Student Beta'));
    expect(screen.queryByText('Account changed in another tab')).not.toBeInTheDocument();
  });
});

describe('Round 4: the current token dies while its replacement is being verified', () => {
  it('old token EXPIRES while the same account’s replacement is pending: the tab moves to the replacement, no sign-out', async () => {
    const api = mockApi(shared);
    const old = shortToken(11, 1); // 1-2 s of life
    const replacement = tokenFor(11, 3600, 2);
    setStoredToken(old);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    const hold = holdUsersMe(api, replacement);

    act(() => otherTabWrites(replacement)); // same account signs in again elsewhere
    await waitFor(() => expect(hold.state.arrived).toBe(true));
    await act(async () => {
      await untilExpired(old); // old token's expiry timer fires meanwhile
    });
    await act(async () => {
      hold.release();
      await new Promise((r) => setTimeout(r, 50));
    });

    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    expect(window.location.pathname).toBe('/dashboard');
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
    expect(getStoredToken()).toBe(replacement);
    await act(async () => {
      await (await import('../api/client')).apiRequest('/users/me');
    });
    expect(last(api.callsTo('GET /api/v1/users/me')).headers.get('Authorization')).toBe(`Bearer ${replacement}`);
  });

  it('delayed 401 for the old token while the same account’s replacement is pending: the tab moves to the replacement', async () => {
    const api = mockApi(shared);
    const old = tokenFor(11, 3600, 1);
    const replacement = tokenFor(11, 7200, 2);
    setStoredToken(old);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    const hold = holdUsersMe(api, replacement);

    act(() => otherTabWrites(replacement));
    await waitFor(() => expect(hold.state.arrived).toBe(true));
    act(() => {
      window.dispatchEvent(new CustomEvent<UnauthorizedDetail>(UNAUTHORIZED_EVENT, { detail: { token: old } }));
    });
    await act(async () => {
      hold.release();
      await new Promise((r) => setTimeout(r, 50));
    });

    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    expect(window.location.pathname).toBe('/dashboard');
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
    expect(getStoredToken()).toBe(replacement);
    await act(async () => {
      await (await import('../api/client')).apiRequest('/users/me');
    });
    expect(last(api.callsTo('GET /api/v1/users/me')).headers.get('Authorization')).toBe(`Bearer ${replacement}`);
  });

  it('old token dies and NO newer token is stored: still signs out as before', async () => {
    mockApi(shared);
    const old = tokenFor(11, 3600, 1);
    setStoredToken(old);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    act(() => {
      window.dispatchEvent(new CustomEvent<UnauthorizedDetail>(UNAUTHORIZED_EVENT, { detail: { token: old } }));
    });
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(getStoredToken()).toBeNull();
  });
});

describe('Round 4: a token that expires while /users/me is in flight is never adopted', () => {
  it('page load: delayed /users/me crosses the token’s expiry -> sign-in page, token removed, never shown as signed in', async () => {
    const api = mockApi(shared);
    const short = shortToken(11, 5);
    const hold = holdUsersMe(api, short);
    const watch = watchShellName('Student Alpha');
    setStoredToken(short);
    renderAt('/dashboard');
    await waitFor(() => expect(hold.state.arrived).toBe(true));
    await act(async () => {
      await untilExpired(short); // token expires while the check is pending
      hold.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(screen.getByText('Your session has expired. Sign in again to continue.')).toBeInTheDocument();
    expect(getStoredToken()).toBeNull();
    expect(watch.seen.value).toBe(false);
    watch.stop();
  });

  it('account switch: B’s token expires while B is being verified -> not adopted, sign-in page', async () => {
    const api = mockApi(shared);
    setStoredToken(tokenFor(11));
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    const shortB = shortToken(12, 6);
    const hold = holdUsersMe(api, shortB);
    const watch = watchShellName('Student Beta');

    act(() => otherTabWrites(shortB));
    await waitFor(() => expect(hold.state.arrived).toBe(true));
    await act(async () => {
      await untilExpired(shortB);
      hold.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(screen.getByText('Your session has expired. Sign in again to continue.')).toBeInTheDocument();
    expect(getStoredToken()).toBeNull();
    expect(watch.seen.value).toBe(false);
    watch.stop();
  });

  it('same account: a replacement that expires during verification is not adopted', async () => {
    const api = mockApi(shared);
    const current = tokenFor(11, 3600, 1);
    setStoredToken(current);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    const shortReplacement = shortToken(11, 7);
    const hold = holdUsersMe(api, shortReplacement);

    act(() => otherTabWrites(shortReplacement));
    await waitFor(() => expect(hold.state.arrived).toBe(true));
    await act(async () => {
      await untilExpired(shortReplacement);
      hold.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    // The profile's stored token is dead, so every tab of the profile ends up signed out.
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(getStoredToken()).toBeNull();
    await act(async () => {
      // Nothing is bound, so the probe goes out without a token and the server says 401.
      await expect((await import('../api/client')).apiRequest('/users/me')).rejects.toMatchObject({ status: 401 });
    });
    expect(last(api.callsTo('GET /api/v1/users/me')).headers.get('Authorization')).toBeNull();
  });
});

describe('Round 4: switching accounts resets page state, also within the same role', () => {
  it('student A → student B: the page is remounted (typed search cleared, list reloaded for B)', async () => {
    const api = mockApi({
      ...shared,
      'GET /api/v1/complaints/mine': (req) =>
        bearerSub(req) === '11'
          ? { body: [{ id: 601, title: 'Alpha only complaint', status: 'submitted', department_name: 'IT Services', created_at: '2026-11-29T05:00:00Z', is_public: false }], headers: { 'X-Total-Count': '1' } }
          : { body: [], headers: { 'X-Total-Count': '0' } },
    });
    setStoredToken(tokenFor(11));
    const user = userEvent.setup();
    renderAt('/complaints');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    const search = await screen.findByPlaceholderText(/search/i);
    await user.type(search, 'typed by A');
    expect(search).toHaveValue('typed by A');

    act(() => otherTabWrites(tokenFor(12)));
    await waitFor(() => expect(shellName()).toBe('Student Beta'));
    const freshSearch = await screen.findByPlaceholderText(/search/i);
    expect(freshSearch).not.toBe(search); // a new element: the page was remounted
    expect(freshSearch).toHaveValue('');
    expect(screen.queryByText('Alpha only complaint')).not.toBeInTheDocument();
    expect(last(api.callsTo('GET /api/v1/complaints/mine')).url.searchParams.get('q')).toBeNull();
    expect(bearerSub(last(api.callsTo('GET /api/v1/complaints/mine')))).toBe('12');
  });
});

describe('Fix 1: network and server failures while checking a session', () => {
  it('a network failure on load keeps the token and offers Retry instead of signing out', async () => {
    const token = tokenFor(11);
    const api = mockApi(shared);
    const original = api.fetchMock.getMockImplementation()!;
    let offline = true;
    api.fetchMock.mockImplementation(async (input, init) => {
      if (offline) throw new TypeError('Failed to fetch');
      return original(input, init);
    });
    setStoredToken(token);
    const user = userEvent.setup();
    renderAt('/dashboard');
    expect(await screen.findByText(/couldn't reach CCMS to confirm your session/i)).toBeInTheDocument();
    expect(getStoredToken()).toBe(token);
    expect(screen.queryByText(/signed out in another tab/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();

    offline = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
  });

  it('a 5xx while switching accounts keeps the new token; reconnecting adopts it with the switch notice', async () => {
    const tokenB = tokenFor(12);
    let serverDown = false;
    mockApi({
      ...shared,
      'GET /api/v1/users/me': (req) => (serverDown ? { status: 503, body: { detail: 'down' } } : whoAmI(req)),
    });
    setStoredToken(tokenFor(11));
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));

    serverDown = true;
    act(() => otherTabWrites(tokenB));
    expect(await screen.findByText(/couldn't reach CCMS to confirm your session/i)).toBeInTheDocument();
    expect(shellName()).toBeUndefined(); // the old account's pages are gone
    expect(getStoredToken()).toBe(tokenB);
    expect(screen.queryByText(/signed out in another tab/i)).not.toBeInTheDocument();

    serverDown = false;
    act(() => window.dispatchEvent(new Event('online'))); // automatic retry on reconnect
    await waitFor(() => expect(shellName()).toBe('Student Beta'));
    expect(screen.getByText('Account changed in another tab')).toBeInTheDocument();
  });

  it('a 401 while checking a stored token removes it (only if still stored) and shows sign-in', async () => {
    const token = tokenFor(11);
    mockApi({ ...shared, 'GET /api/v1/users/me': () => ({ status: 401, body: { detail: 'revoked' } }) });
    setStoredToken(token);
    renderAt('/dashboard');
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(getStoredToken()).toBeNull();
    expect(screen.getByText('Your session has expired. Sign in again to continue.')).toBeInTheDocument();
  });
});

describe('Fix 2: expired tokens seen through storage events', () => {
  it('an expired token written by another tab is removed and this tab signs out', async () => {
    mockApi(shared);
    setStoredToken(tokenFor(11));
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    const expired = tokenFor(12, -60, 4);
    act(() => otherTabWrites(expired));
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(getStoredToken()).toBeNull();
    expect(screen.getByText('Your session has expired. Sign in again to continue.')).toBeInTheDocument();
  });
});

describe('CCMS-02: sign-out and stale sessions across tabs', () => {
  it('XT-3: signing out in another tab signs this tab out too, with a clear notice', async () => {
    mockApi(shared);
    setStoredToken(tokenFor(21));
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBeTruthy());

    act(() => otherTabWrites(null));
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(screen.getByText('You were signed out in another tab. Sign in again to continue.')).toBeInTheDocument();
  });

  it('signing out here clears storage and leaves no session behind', async () => {
    mockApi(shared);
    setStoredToken(tokenFor(11));
    const user = userEvent.setup();
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    await user.click(screen.getAllByRole('button', { name: /sign out/i })[0]);
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(getStoredToken()).toBeNull();
  });

  it('a stale tab signing out never deletes a newer account’s token', async () => {
    mockApi(shared);
    setStoredToken(tokenFor(11));
    const user = userEvent.setup();
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));

    const tokenB = tokenFor(12);
    window.localStorage.setItem(TOKEN_KEY, tokenB); // B signed in elsewhere; event not delivered yet
    await user.click(screen.getAllByRole('button', { name: /sign out/i })[0]);
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(getStoredToken()).toBe(tokenB);
  });

  it('a sign-out that arrives while an account switch is still being verified cancels the switch', async () => {
    let releaseB!: () => void;
    const gate = new Promise<void>((r) => (releaseB = r));
    const api = mockApi(shared);
    const original = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation(async (input, init) => {
      const req = { headers: new Headers(init?.headers) } as MockRequest;
      if (bearerSub(req) === '12') await gate; // hold only B's verification
      return original(input, init);
    });
    setStoredToken(tokenFor(11));
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));

    act(() => otherTabWrites(tokenFor(12))); // switch starts; B's /users/me is held
    await waitFor(() => expect(screen.getByText(/checking your session/i)).toBeInTheDocument());
    act(() => otherTabWrites(null)); // ...and the other tab signs out before it finishes
    await act(async () => {
      releaseB();
      await gate;
    });
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(screen.getByText('You were signed out in another tab. Sign in again to continue.')).toBeInTheDocument();
    expect(shellName()).toBeUndefined();
    expect(getStoredToken()).toBeNull();
  });

  it('a delayed 401 for the previous account does not end the newer session', async () => {
    mockApi(shared);
    const tokenA = tokenFor(11);
    const tokenB = tokenFor(12);
    setStoredToken(tokenA);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    act(() => otherTabWrites(tokenB));
    await waitFor(() => expect(shellName()).toBe('Student Beta'));

    // An old request made with A's token finally comes back 401 (the client names the token).
    act(() => {
      window.dispatchEvent(new CustomEvent<UnauthorizedDetail>(UNAUTHORIZED_EVENT, { detail: { token: tokenA } }));
    });
    expect(shellName()).toBe('Student Beta');
    expect(getStoredToken()).toBe(tokenB);

    // A 401 for the CURRENT token still ends the session.
    act(() => {
      window.dispatchEvent(new CustomEvent<UnauthorizedDetail>(UNAUTHORIZED_EVENT, { detail: { token: tokenB } }));
    });
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(screen.getByText('Your session has expired. Sign in again to continue.')).toBeInTheDocument();
    expect(getStoredToken()).toBeNull();
  });

  it('the expiry timer of a replaced token does not end the newer session', async () => {
    mockApi(shared);
    const shortA = shortToken(11, 1); // 1-2 s of life
    const longB = tokenFor(12, 3600, 2);
    setStoredToken(shortA);
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    act(() => otherTabWrites(longB));
    await waitFor(() => expect(shellName()).toBe('Student Beta'));

    await untilExpired(shortA); // past A's expiry
    expect(shellName()).toBe('Student Beta');
    expect(window.location.pathname).toBe('/dashboard');
    expect(getStoredToken()).toBe(longB);
  });

  it('the current token still expires on time and only removes its own token', async () => {
    mockApi(shared);
    setStoredToken(shortToken(11, 3));
    renderAt('/dashboard');
    await waitFor(() => expect(shellName()).toBe('Student Alpha'));
    await waitFor(() => expect(window.location.pathname).toBe('/login'), { timeout: 3000 });
    expect(screen.getByText('Your session has expired. Sign in again to continue.')).toBeInTheDocument();
    expect(getStoredToken()).toBeNull();
  });
});
