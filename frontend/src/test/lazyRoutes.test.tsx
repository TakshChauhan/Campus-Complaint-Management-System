import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { isChunkLoadError, RouteErrorBoundary } from '../routes/lazyRoutes';
import { mockApi } from './mockApi';

const adminModule = vi.hoisted(() => ({ loads: 0 }));
vi.mock('../pages/AdminDashboard', () => {
  adminModule.loads += 1;
  return { default: () => <h1>Admin overview (mock)</h1> };
});

const CHUNK_ERROR = new TypeError('Failed to fetch dynamically imported module: https://ccms.example/assets/AdminDashboard-abc.js');

function Thrower({ error }: { error: unknown }): JSX.Element {
  throw error;
}

describe('code-split routes', () => {
  let reload: ReturnType<typeof vi.fn>;
  const realLocation = window.location;

  beforeEach(() => {
    reload = vi.fn();
    Object.defineProperty(window, 'location', { value: { ...realLocation, reload }, configurable: true, writable: true });
    window.sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined); // React logs caught errors
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { value: realLocation, configurable: true, writable: true });
    vi.restoreAllMocks();
  });

  it('recognises chunk-load errors from Chrome, Firefox and Safari only', () => {
    expect(isChunkLoadError(CHUNK_ERROR)).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('reloads once to fetch a new version, then offers a manual reload instead of looping', async () => {
    const first = render(<RouteErrorBoundary pathname="/admin"><Thrower error={CHUNK_ERROR} /></RouteErrorBoundary>);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(/loading page/i);
    first.unmount();

    render(<RouteErrorBoundary pathname="/admin"><Thrower error={CHUNK_ERROR} /></RouteErrorBoundary>);
    expect(reload).toHaveBeenCalledTimes(1); // still within the cooldown: no second automatic reload
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn't be loaded/i);
    await userEvent.click(screen.getByRole('button', { name: /reload/i }));
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('shows a plain error for other page crashes without reloading, and clears it on navigation', () => {
    const view = render(<RouteErrorBoundary pathname="/staff"><Thrower error={new Error('boom')} /></RouteErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent(/something went wrong/i);
    expect(reload).not.toHaveBeenCalled();

    view.rerender(<RouteErrorBoundary pathname="/profile"><p>Profile page</p></RouteErrorBoundary>);
    expect(screen.getByText('Profile page')).toBeInTheDocument();
  });

  it('does not download dashboard code for a signed-out visitor', async () => {
    Object.defineProperty(window, 'location', { value: realLocation, configurable: true, writable: true });
    mockApi({});
    window.history.replaceState(null, '', '/admin');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(adminModule.loads).toBe(0);
  });
});
