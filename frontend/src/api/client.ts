/**
 * Centralised, typed HTTP client for the CCMS FastAPI backend.
 *
 * VITE_API_BASE_URL is the backend ORIGIN (e.g. http://localhost:8000). A value
 * that already ends in /api/v1 is accepted and normalised, so the prefix is never
 * duplicated (".../api/v1/api/v1/...").
 */
import { readTokenSubject } from '../lib/jwt';
import { ApiValidationErrorItem } from '../types';

export const API_PREFIX = '/api/v1';

export function normalizeApiBase(raw: string | undefined | null): string {
  const fallback = 'http://localhost:8000';
  let base = (raw ?? '').trim();
  if (!base) return fallback;
  base = base.replace(/\/+$/, '');
  base = base.replace(/\/api\/v1$/i, '');
  return base || fallback;
}

export const API_BASE_URL = normalizeApiBase(import.meta.env.VITE_API_BASE_URL);

/** Build a full URL. `path` is either an /api/v1 resource ("/complaints") or a root path ("/health"). */
export function apiUrl(path: string, { versioned = true }: { versioned?: boolean } = {}): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${versioned ? API_PREFIX : ''}${clean}`;
}

// ---------------------------------------------------------------- token storage
//
// Session model (CCMS-01/02):
// - localStorage holds this browser profile's CURRENT session token. Every tab
//   shares it and it survives a refresh, so it decides which account a new or
//   refreshed tab restores. One browser profile = one signed-in account.
// - Each tab binds its requests to the token it actually adopted (the in-memory
//   `sessionToken` below). A request never re-reads localStorage at send time,
//   so another tab signing in cannot change whose token an open page sends.
// - AuthContext keeps the two in step: it listens for `storage` events and
//   switches or ends this tab's session when another tab changes the token.
//   Every destructive action is compare-and-act on the token it belongs to.

export const TOKEN_KEY = 'ccms_auth_token';

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Storage unavailable (private mode). The session then lasts until reload.
  }
}

export function removeStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

/** Name of the cross-tab lock that serialises every token write and removal. */
export const TOKEN_LOCK_NAME = 'ccms-auth-token';

type LockCapableNavigator = Navigator & { locks?: { request: LockManager['request'] } };

/**
 * Run `op` while holding the cross-tab token lock (Web Locks API, supported by
 * current Chrome, Edge, Firefox and Safari). Every token write and every
 * conditional removal in every tab goes through this lock, so one tab's
 * check-then-remove can never interleave with another tab's write.
 *
 * Fallback: when Web Locks is missing (old browsers, non-secure http:// origins,
 * the test DOM) or the lock request itself fails before `op` ran (e.g. a
 * SecurityError in a sandboxed/opaque-origin context), `op` runs directly, once.
 * That keeps this tab's own ordering but cannot serialise two tabs: a
 * check-then-remove may then interleave with another tab's write (small window;
 * see the limitations in the integration report). An error thrown by `op`
 * itself is passed on and `op` is not retried.
 */
export function withTokenLock<T>(op: () => T): Promise<T> {
  const runDirectly = (): Promise<T> => {
    try {
      return Promise.resolve(op());
    } catch (err) {
      return Promise.reject(err);
    }
  };
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as LockCapableNavigator);
  if (!nav?.locks || typeof nav.locks.request !== 'function') return runDirectly();
  let ran = false;
  const locked = (): T => {
    ran = true;
    return op();
  };
  try {
    return (nav.locks.request(TOKEN_LOCK_NAME, { mode: 'exclusive' }, locked) as Promise<T>).catch((err: unknown) => {
      if (ran) throw err; // op ran and failed: do not run it twice
      return runDirectly();
    });
  } catch {
    return runDirectly(); // request() threw synchronously
  }
}

/** Store this tab's new session token (serialised with every other tab's token change). */
export function storeToken(token: string): Promise<void> {
  return withTokenLock(() => setStoredToken(token));
}

/**
 * Remove the stored token only if it is still `expected`, atomically with
 * respect to other tabs' token writes. A stale tab (or a late 401 / expiry
 * timer) must never delete a newer session's token.
 */
export function removeStoredTokenIf(expected: string | null): Promise<boolean> {
  if (!expected) return Promise.resolve(false);
  return withTokenLock(() => {
    try {
      if (window.localStorage.getItem(TOKEN_KEY) !== expected) return false;
      window.localStorage.removeItem(TOKEN_KEY);
      return true;
    } catch {
      return false;
    }
  });
}

// The token this tab's session belongs to. Module state is per tab (each tab
// has its own JavaScript realm), so this is the per-tab binding. Set only by
// AuthContext.
let sessionToken: string | null = null;
// True while an account switch is being verified: the old account's token is
// unbound and the new one not yet adopted. Authenticated requests made in that
// window (e.g. by an async submit handler of the old account's page that has
// not unmounted yet) are refused locally instead of being sent.
let sessionSuspended = false;

export function setSessionToken(token: string | null, opts: { suspended?: boolean } = {}): void {
  sessionToken = token;
  sessionSuspended = token === null && opts.suspended === true;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

/** Fired when an authenticated request is rejected with 401 (expired or revoked session). */
export const UNAUTHORIZED_EVENT = 'ccms:unauthorized';

/** `detail` of UNAUTHORIZED_EVENT: the exact token the rejected request carried. */
export interface UnauthorizedDetail {
  token: string;
}

// ---------------------------------------------------------------- errors

export class ApiClientError extends Error {
  status: number;
  validationErrors?: ApiValidationErrorItem[];
  rawDetail?: unknown;

  constructor(status: number, message: string, validationErrors?: ApiValidationErrorItem[], rawDetail?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.validationErrors = validationErrors;
    this.rawDetail = rawDetail;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

/**
 * The account this tab shows changed while the request was in flight, so its
 * result was discarded (the request itself may still have run on the server
 * for the account that sent it).
 */
export class StaleSessionError extends ApiClientError {
  constructor() {
    super(0, 'Your account changed in another tab, so this result was discarded.');
    this.name = 'StaleSessionError';
  }
}

/** Map a validation error's field path ("body -> title") to the form field name ("title"). */
export function fieldFromLoc(field: string): string {
  const parts = field.split('->').map((p) => p.trim());
  return parts[parts.length - 1] || field;
}

function messageFromBody(status: number, body: unknown): { message: string; validationErrors?: ApiValidationErrorItem[] } {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === 'string') return { message: detail };
    if (detail && typeof detail === 'object' && !Array.isArray(detail) && 'message' in detail && typeof (detail as Record<string, unknown>).message === 'string') {
      return { message: (detail as Record<string, unknown>).message as string };
    }
    if (Array.isArray(detail)) {
      const validationErrors: ApiValidationErrorItem[] = detail.map((item: Record<string, unknown>) => ({
        field:
          typeof item.field === 'string'
            ? item.field
            : Array.isArray(item.loc)
              ? (item.loc as unknown[]).join(' -> ')
              : 'field',
        message: String(item.message ?? item.msg ?? 'Invalid value').replace(/^Value error, /, ''),
        type: typeof item.type === 'string' ? item.type : undefined,
      }));
      const message = validationErrors.map((v) => v.message).join(' ');
      return { message: message || 'Some fields are invalid.', validationErrors };
    }
  }
  if (status >= 500) return { message: 'The CCMS server ran into a problem. Try again in a moment.' };
  return { message: `Request failed (${status}).` };
}

// ---------------------------------------------------------------- request

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Attach this tab's session token (default true). */
  auth?: boolean;
  /**
   * Send exactly this token instead of the tab's session token. Used while a
   * token is being verified before this tab adopts it, and to pin a multi-step
   * flow (Google account linking) to the account that started it.
   */
  token?: string | null;
  /** Prefix the path with /api/v1 (default true). */
  versioned?: boolean;
  /** Treat non-2xx statuses in this list as successful responses (e.g. 503 readiness). */
  acceptStatuses?: number[];
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ApiResult<T> {
  data: T;
  headers: Headers;
  status: number;
}

export const READ_TIMEOUT_MS = 75_000;

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  // Bound reads even when the caller does not provide its own deadline.
  // Leave mutations unchanged: aborting a write cannot undo a server commit.
  const timeoutMs = options.timeoutMs ?? ((options.method ?? 'GET') === 'GET' ? READ_TIMEOUT_MS : 0);
  if (!timeoutMs) return sendRequest<T>(path, options);

  // Keep the deadline active through response body consumption.
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, timeoutMs);
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener('abort', cancel);
  try {
    return await sendRequest<T>(path, { ...options, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted && !options.signal?.aborted) {
      throw new ApiClientError(0, 'The server took too long to respond. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}

async function sendRequest<T>(path: string, options: RequestOptions): Promise<ApiResult<T>> {
  const { method = 'GET', body, auth = true, versioned = true, acceptStatuses = [], signal } = options;
  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  // Never read localStorage here: another tab may have replaced it (CCMS-01).
  const usesSessionToken = auth && options.token === undefined;
  const token = auth ? (usesSessionToken ? sessionToken : options.token ?? null) : null;
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (usesSessionToken && !token && sessionSuspended) {
    // Mid-switch: never send a request on behalf of an account this tab no longer shows.
    throw new StaleSessionError();
  }

  let response: Response;
  try {
    response = await fetch(apiUrl(path, { versioned }), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiClientError(0, "Can't reach the CCMS server. Check your connection and try again.");
  }

  // Only an authenticated request can mean "your session ended". A 401 from the
  // login endpoint is just wrong credentials and must not trigger a logout notice.
  // The event names the token that was rejected; AuthContext ends the session
  // (and clears storage) only if that is still the current token, so a delayed
  // 401 from an older session cannot sign out a newer one.
  if (response.status === 401 && token) {
    window.dispatchEvent(new CustomEvent<UnauthorizedDetail>(UNAUTHORIZED_EVENT, { detail: { token } }));
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  let data: unknown = null;
  try {
    data = isJson ? await response.json() : await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (response.ok && options.timeoutMs && response.status !== 204 && response.status !== 205) {
      throw new ApiClientError(0, 'The response was incomplete. Please try again.');
    }
    data = null;
  }

  // A response (success or error) to a request sent for an account this tab no
  // longer shows must never reach the caller: it would show the previous
  // account's data, or its error, under the new account.
  if (usesSessionToken && token && !belongsToCurrentSession(token)) {
    throw new StaleSessionError();
  }

  if (!response.ok && !acceptStatuses.includes(response.status)) {
    const { message, validationErrors } = messageFromBody(response.status, data);
    throw new ApiClientError(response.status, message, validationErrors, data);
  }

  return { data: data as T, headers: response.headers, status: response.status };
}

/**
 * True if a request sent with `sentToken` still belongs to this tab's session:
 * the same token, or a newer token for the same user (same account signed in
 * again). False after a switch to another account, or while a switch or
 * sign-out is in progress (no session token).
 */
function belongsToCurrentSession(sentToken: string): boolean {
  if (sessionToken === sentToken) return true;
  if (!sessionToken) return false;
  const sent = readTokenSubject(sentToken);
  return sent !== null && sent === readTokenSubject(sessionToken);
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { data } = await apiRequest<T>(path, options);
  return data;
}

/** User-facing message for any thrown error. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
