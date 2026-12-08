import React from 'react';
import { Button, Spinner } from '../components/ui';

/**
 * Route-based code splitting helpers.
 *
 * Each page except the sign-in page is downloaded the first time it is shown.
 * Pages render inside the route guards, so a signed-out visitor never
 * downloads dashboard code.
 */

const RETRY_DELAY_MS = 800;
const RELOAD_KEY = 'ccms_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 30_000;

/** React.lazy with one retry, for a brief network drop while a page chunk loads. */
export function lazyPage<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return React.lazy(() =>
    load().catch(() => new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAY_MS)).then(load)),
  );
}

export function RouteLoading() {
  return (
    <div className="session-loading" role="status" aria-live="polite">
      <Spinner size={28} />
      <span>Loading page…</span>
    </div>
  );
}

/** Errors browsers raise when a code-split file cannot be downloaded. */
export function isChunkLoadError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|error loading dynamically imported module/i.test(text);
}

/**
 * After a redeploy, an open tab may ask for page files that no longer exist.
 * Reload once to get the new version; the cooldown stops a reload loop when
 * the network itself is down.
 */
function reloadOnceForNewVersion(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_COOLDOWN_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false; // storage blocked: let the person press Reload
  }
  window.location.reload();
  return true;
}

type BoundaryProps = { pathname: string; children: React.ReactNode };
type BoundaryState = { error: unknown; reloading: boolean };

export class RouteErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null, reloading: false };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { error };
  }

  componentDidCatch(error: unknown) {
    if (isChunkLoadError(error) && reloadOnceForNewVersion()) this.setState({ reloading: true });
  }

  componentDidUpdate(prev: BoundaryProps) {
    // Navigating elsewhere clears the error, without remounting healthy pages.
    if (prev.pathname !== this.props.pathname && this.state.error) this.setState({ error: null, reloading: false });
  }

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    if (reloading) return <RouteLoading />;
    const chunk = isChunkLoadError(error);
    return (
      <div className="session-loading" role="alert">
        <p>
          {chunk
            ? "This page couldn't be loaded. Check your connection, or reload to get the latest version of CCMS."
            : 'Something went wrong while showing this page.'}
        </p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </div>
    );
  }
}
