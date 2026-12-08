import { getSessionToken } from './client';

/**
 * Lets callers that ask for the same data at the same moment share one
 * request. Used where two independent components load the same thing on
 * mount (for example the sidebar and the staff dashboard both need the staff
 * hostel scope).
 *
 * Safety rules:
 * - Nothing is cached. The entry is dropped as soon as the request settles,
 *   so the next caller always gets a fresh answer from the server (no stale
 *   access-control data).
 * - The key includes this tab's session token, so a request is never shared
 *   across accounts (cross-tab account switching, CCMS-01).
 * - Each caller keeps its own AbortSignal. One caller leaving does not cancel
 *   the request for the others; the request is cancelled only when every
 *   caller has left.
 */
type Entry<T> = { promise: Promise<T>; controller: AbortController; waiting: number };

const pending = new Map<string, Entry<unknown>>();

function abortError(): DOMException {
  return new DOMException('The request was aborted.', 'AbortError');
}

export function shareInFlight<T>(
  name: string,
  start: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) return Promise.reject(abortError());

  const key = `${name}\u0000${getSessionToken() ?? ''}`;
  let entry = pending.get(key) as Entry<T> | undefined;
  if (!entry) {
    const controller = new AbortController();
    const created: Entry<T> = { controller, waiting: 0, promise: start(controller.signal) };
    const drop = () => {
      if (pending.get(key) === created) pending.delete(key);
    };
    created.promise.then(drop, drop);
    pending.set(key, created);
    entry = created;
  }

  const shared = entry;
  shared.waiting += 1;

  return new Promise<T>((resolve, reject) => {
    let left = false;
    const leave = () => {
      left = true;
      shared.waiting -= 1;
      signal?.removeEventListener('abort', onAbort);
    };
    function onAbort() {
      if (left) return;
      leave();
      if (shared.waiting === 0) {
        shared.controller.abort();
        if (pending.get(key) === shared) pending.delete(key);
      }
      reject(abortError());
    }
    signal?.addEventListener('abort', onAbort);
    shared.promise.then(
      (value) => {
        if (left) return;
        leave();
        resolve(value);
      },
      (error) => {
        if (left) return;
        leave();
        reject(error);
      },
    );
  });
}

/** Test helper: forget any in-flight entries. */
export function resetInFlightForTests(): void {
  pending.clear();
}
