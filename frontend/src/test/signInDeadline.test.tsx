import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getCurrentUserApi, loginApi } from '../api/auth';
import { SlowServerHint } from '../components/SlowServerHint';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each(['login', 'restore'])('bounds a stalled %s without replaying it', async (mode) => {
  vi.useFakeTimers();
  const request = vi.fn((_: string, options: RequestInit) => new Promise((_, reject) => {
    options.signal!.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
  }));
  vi.stubGlobal('fetch', request);
  const pending = mode === 'login' ? loginApi({ email: 'a@example.org', password: 'test' }) : getCurrentUserApi('test');
  const check = expect(pending).rejects.toMatchObject({ status: 0, message: expect.stringContaining('try again') });
  await vi.advanceTimersByTimeAsync(75_000);
  await check;
  expect(request).toHaveBeenCalledTimes(1);
});

it('only displays startup guidance after three seconds', () => {
  vi.useFakeTimers();
  render(<SlowServerHint />);
  expect(screen.queryByRole('status')).toBeNull();
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.getByRole('status')).toHaveTextContent('waking up');
});
