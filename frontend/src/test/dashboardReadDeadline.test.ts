import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch, READ_TIMEOUT_MS, setSessionToken } from '../api/client';
import { getMyComplaintsApi } from '../api/complaints';
import { getAdminMetricsSummaryApi } from '../api/admin';
import { getMyHostelScopeApi } from '../api/staff';
import { getMyHmcGroupsApi } from '../api/hmc';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setSessionToken(null);
});

function stalledFetch() {
  const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
    init.signal?.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')), { once: true });
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

it.each([
  ['student', () => getMyComplaintsApi()],
  ['admin', () => getAdminMetricsSummaryApi()],
  ['staff', () => getMyHostelScopeApi()],
  ['hmc', () => getMyHmcGroupsApi()],
] as const)('bounds a stalled %s dashboard read without replay', async (_role, load) => {
  vi.useFakeTimers();
  const fetchMock = stalledFetch();
  const pending = load();
  const check = expect(pending).rejects.toMatchObject({ status: 0, message: expect.stringContaining('too long') });
  await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
  await check;
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('preserves caller cancellation instead of reporting it as a timeout', async () => {
  vi.useFakeTimers();
  const fetchMock = stalledFetch();
  const controller = new AbortController();
  const pending = getMyHmcGroupsApi(controller.signal);
  const check = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  controller.abort();
  await check;
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('bounds stalled response body consumption as well as fetch', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => ({
    status: 200, ok: true, headers: new Headers({ 'content-type': 'application/json' }),
    json: () => new Promise((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')), { once: true });
    }),
  }));
  vi.stubGlobal('fetch', fetchMock);
  const pending = apiFetch('/departments');
  const check = expect(pending).rejects.toMatchObject({ status: 0, message: expect.stringContaining('too long') });
  await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
  await check;
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('does not add an implicit deadline or retry to mutations', async () => {
  vi.useFakeTimers();
  let finish!: (response: Response) => void;
  const fetchMock = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal('fetch', fetchMock);
  const pending = apiFetch('/complaints', { method: 'POST', body: {} });
  await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS * 2);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  finish(new Response('{}', { headers: { 'content-type': 'application/json' } }));
  await expect(pending).resolves.toEqual({});
});
