import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../App';
import { setSessionToken, setStoredToken } from '../api/client';
import { resetInFlightForTests, shareInFlight } from '../api/inflight';
import { DEPARTMENTS, HOSTEL_DEPARTMENT_ID, makeStaffScope, makeToken, makeUser, mockApi } from './mockApi';

/**
 * Measured in Chrome against a local stack: every /staff load sent
 * GET /staff/me/hostels twice, once for the sidebar (Residence Verification
 * link) and once for the dashboard (hostel scope). One request is enough.
 */
describe('staff dashboard requests', () => {
  it('asks for the staff hostel scope once per load and feeds both the sidebar and the dashboard', async () => {
    const warden = makeUser({ id: 5, name: 'Meera Iyer', role: 'staff', department_id: HOSTEL_DEPARTMENT_ID });
    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: warden }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(HOSTEL_DEPARTMENT_ID, [1]) }),
      'GET /api/v1/staff/complaints': () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
    });
    setStoredToken(makeToken());
    window.history.replaceState(null, '', '/staff');
    render(<App />);

    expect(await screen.findByRole('link', { name: /residence verification/i })).toBeInTheDocument();
    expect(await screen.findByText(/assigned hostels:/i)).toBeInTheDocument();
    expect(api.callsTo('GET /api/v1/staff/me/hostels')).toHaveLength(1);
  });
});

describe('shareInFlight safety rules', () => {
  const deferred = <T,>() => {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => { resolve = r; });
    return { promise, resolve };
  };

  it('shares one request between concurrent callers and caches nothing afterwards', async () => {
    resetInFlightForTests();
    setSessionToken('token-a');
    const gate = deferred<string>();
    const start = vi.fn(() => gate.promise);
    const a = shareInFlight('scope', start);
    const b = shareInFlight('scope', start);
    expect(start).toHaveBeenCalledTimes(1);
    gate.resolve('scope-a');
    await expect(Promise.all([a, b])).resolves.toEqual(['scope-a', 'scope-a']);

    start.mockImplementation(() => Promise.resolve('fresh'));
    await expect(shareInFlight('scope', start)).resolves.toBe('fresh');
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('never shares a request across accounts', async () => {
    resetInFlightForTests();
    const start = vi.fn(() => new Promise<string>(() => undefined));
    setSessionToken('token-a');
    void shareInFlight('scope', start);
    setSessionToken('token-b');
    void shareInFlight('scope', start);
    expect(start).toHaveBeenCalledTimes(2);
    setSessionToken(null);
  });

  it('one caller leaving does not cancel the others; the last one leaving cancels the request', async () => {
    resetInFlightForTests();
    setSessionToken('token-a');
    const gate = deferred<string>();
    let sharedSignal!: AbortSignal;
    const start = (signal: AbortSignal) => { sharedSignal = signal; return gate.promise; };
    const first = new AbortController();
    const second = new AbortController();
    const a = shareInFlight('scope', start, first.signal);
    const b = shareInFlight('scope', start, second.signal);

    first.abort();
    await expect(a).rejects.toMatchObject({ name: 'AbortError' });
    expect(sharedSignal.aborted).toBe(false);
    gate.resolve('still-here');
    await expect(b).resolves.toBe('still-here');

    const third = new AbortController();
    const c = shareInFlight('scope', () => new Promise<string>(() => undefined), third.signal);
    third.abort();
    await expect(c).rejects.toMatchObject({ name: 'AbortError' });
  });
});
