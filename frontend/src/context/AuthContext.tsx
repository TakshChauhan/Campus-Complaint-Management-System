import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { UserRole, UserSafeResponse } from '../types';
import {
  exchangeGoogleLinkTicketApi,
  exchangeGoogleTicketApi,
  getCurrentUserApi,
  loginApi,
  LoginPayload,
  registerApi,
  RegisterPayload,
  startGoogleAuthApi,
  startGoogleLinkApi,
} from '../api/auth';
import {
  API_BASE_URL,
  ApiClientError,
  getStoredToken,
  removeStoredTokenIf,
  setSessionToken,
  StaleSessionError,
  storeToken,
  TOKEN_KEY,
  UNAUTHORIZED_EVENT,
  UnauthorizedDetail,
} from '../api/client';
import { updateMyProfileApi } from '../api/users';
import { isTokenExpired, readTokenExpiry, readTokenSubject } from '../lib/jwt';
import { generatePkceChallenge, generatePkceVerifier } from '../utils/crypto';

/**
 * - restoring: a stored token is being checked (pages are not rendered).
 * - unreachable: the stored token could not be checked because the server or
 *   network failed. The token is kept; the UI offers Retry (and retries on
 *   reconnect) instead of pretending the user was signed out.
 */
export type AuthStatus = 'restoring' | 'authenticated' | 'anonymous' | 'unreachable';

/**
 * Why the session ended or changed — shown once.
 * - expired / signed_out: on the sign-in page.
 * - signed_out_elsewhere: this tab's account was signed out in another tab.
 * - switched_account: another tab signed in as a different account, so this tab
 *   now shows that account (banner in the app shell).
 */
export type SessionNotice = 'expired' | 'signed_out' | 'signed_out_elsewhere' | 'switched_account' | null;

interface AuthContextValue {
  status: AuthStatus;
  user: UserSafeResponse | null;
  notice: SessionNotice;
  clearNotice: () => void;
  login: (payload: LoginPayload) => Promise<UserSafeResponse>;
  loginWithGoogle: () => Promise<UserSafeResponse>;
  linkGoogleAccount: () => Promise<UserSafeResponse>;
  /** Creates the account only. Does NOT sign the user in. */
  register: (payload: RegisterPayload) => Promise<UserSafeResponse>;
  logout: (reason?: SessionNotice) => void;
  refreshProfile: () => Promise<void>;
  /**
   * Change the signed-in user's name (PATCH /users/me). The request is pinned to
   * the token of the account that started the edit; if this tab switched to a
   * different account meanwhile, the result is not applied and StaleSessionError
   * is thrown.
   */
  updateProfile: (changes: { name: string }) => Promise<UserSafeResponse>;
  /** Re-check the stored session after a network/server failure (status 'unreachable'). */
  retrySession: () => void;
}

/** 401/403: the token itself is invalid, revoked or belongs to an inactive account. */
function isTokenRejection(err: unknown): err is ApiClientError {
  return err instanceof ApiClientError && (err.status === 401 || err.status === 403);
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const GOOGLE_MESSAGE_SUCCESS = 'CCMS_GOOGLE_AUTH_SUCCESS';
export const GOOGLE_MESSAGE_ERROR = 'CCMS_GOOGLE_AUTH_ERROR';
export const GOOGLE_LINK_MESSAGE_SUCCESS = 'CCMS_GOOGLE_LINK_SUCCESS';
export const GOOGLE_LINK_MESSAGE_ERROR = 'CCMS_GOOGLE_LINK_ERROR';

/**
 * Accept a postMessage only if it comes from the popup we opened AND from the
 * backend callback origin (or this app's origin when the API is proxied).
 */
export function isTrustedGoogleMessage(
  event: Pick<MessageEvent, 'origin' | 'source' | 'data'>,
  popup: Window | null,
  apiOrigin: string,
  appOrigin: string,
): boolean {
  if (!popup || event.source !== popup) return false;
  if (event.origin !== apiOrigin && event.origin !== appOrigin) return false;
  const data = event.data as { type?: unknown } | null;
  if (!data || typeof data !== 'object') return false;
  return (
    data.type === GOOGLE_MESSAGE_SUCCESS ||
    data.type === GOOGLE_MESSAGE_ERROR ||
    data.type === GOOGLE_LINK_MESSAGE_SUCCESS ||
    data.type === GOOGLE_LINK_MESSAGE_ERROR
  );
}

/** Landing page for each role after sign-in. */
export function homePathForRole(role: UserRole): string {
  if (role === 'admin') return '/admin';
  if (role === 'staff') return '/staff';
  if (role === 'hmc') return '/hmc';
  return '/dashboard';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [user, setUser] = useState<UserSafeResponse | null>(null);
  const [notice, setNotice] = useState<SessionNotice>(null);
  const expiryTimer = useRef<number | null>(null);
  // The token and profile THIS tab's identity belongs to. Refs, not state, so
  // event handlers and timers always compare against the latest values.
  const tokenRef = useRef<string | null>(null);
  const userRef = useRef<UserSafeResponse | null>(null);
  // Bumped whenever the session changes; a token check that started under an
  // older generation discards its result instead of overwriting a newer session.
  const generation = useRef(0);

  const clearExpiryTimer = () => {
    if (expiryTimer.current !== null) {
      window.clearTimeout(expiryTimer.current);
      expiryTimer.current = null;
    }
  };

  /**
   * Bind this tab's requests to `token` (or to no token). `suspended`: an account
   * switch is being verified, so authenticated requests must be refused rather
   * than sent without a token.
   */
  const bindToken = (token: string | null, suspended = false) => {
    tokenRef.current = token;
    setSessionToken(token, { suspended });
  };

  /**
   * End this tab's session.
   * - `onlyIfToken`: do nothing unless this tab still holds exactly that token, so
   *   a delayed 401 or an old expiry timer cannot end a newer session.
   * - `clearStorage`: also remove the shared token, but only if storage still
   *   holds this tab's token (a stale tab never deletes a newer account's token).
   */
  const endSession = useCallback(
    (reason: SessionNotice, opts: { onlyIfToken?: string; clearStorage?: boolean } = {}) => {
      const current = tokenRef.current;
      if (opts.onlyIfToken !== undefined && opts.onlyIfToken !== current) return;
      generation.current += 1;
      clearExpiryTimer();
      if (opts.clearStorage !== false) void removeStoredTokenIf(current);
      bindToken(null);
      userRef.current = null;
      setUser(null);
      setStatus('anonymous');
      setNotice(reason);
    },
    [],
  );

  // Set below; lets the expiry/401 handler hand over to a newer stored token
  // without a circular useCallback dependency.
  const adoptRef = useRef<(token: string, previous: UserSafeResponse | null) => Promise<void>>();

  /**
   * This tab's current token expired or was rejected (401). If storage already
   * holds a different, unexpired token - typically the same account signed in
   * again in another tab and its verification is still pending - verify and adopt
   * that one instead of signing out. Otherwise end the session as before.
   * Ignored unless `token` is still this tab's token.
   */
  const onCurrentTokenDead = useCallback(
    (token: string) => {
      if (tokenRef.current !== token) return;
      const stored = getStoredToken();
      if (stored && stored !== token && !isTokenExpired(stored) && adoptRef.current) {
        const previous = userRef.current;
        const sameAccount = previous !== null && readTokenSubject(stored) === String(previous.id);
        clearExpiryTimer();
        bindToken(null, true); // refuse requests until the stored token is verified
        // Same account: keep the page mounted during the short check.
        if (!sameAccount) setStatus('restoring');
        void adoptRef.current(stored, previous);
        return;
      }
      endSession('expired', { onlyIfToken: token });
    },
    [endSession],
  );

  /**
   * Schedule the end of this token's session at its exp. Always asynchronous, so
   * a caller that is still setting up the session never sees it end mid-way.
   */
  const scheduleExpiry = useCallback(
    (token: string) => {
      clearExpiryTimer();
      const expiry = readTokenExpiry(token);
      if (expiry === null) return;
      const delay = Math.max(0, expiry - Date.now());
      // setTimeout overflows above ~24.8 days; tokens are far shorter, but be safe.
      if (delay < 2_147_000_000) {
        expiryTimer.current = window.setTimeout(() => onCurrentTokenDead(token), delay);
      }
    },
    [onCurrentTokenDead],
  );

  /**
   * Make (token, profile) this tab's session. Returns false, and changes nothing,
   * if the token has already expired (e.g. it expired while /users/me was in
   * flight): an expired token is never adopted.
   */
  const applySession = useCallback(
    (token: string, profile: UserSafeResponse, nextNotice: SessionNotice): boolean => {
      if (isTokenExpired(token)) return false;
      bindToken(token);
      userRef.current = profile;
      scheduleExpiry(token);
      setUser(profile);
      setNotice(nextNotice);
      setStatus('authenticated');
      return true;
    },
    [scheduleExpiry],
  );

  /** A token expired while it was being verified: discard it and show sign-in. */
  const rejectExpiredDuringCheck = useCallback((token: string) => {
    generation.current += 1; // like endSession: any other pending check is now stale
    void removeStoredTokenIf(token);
    clearExpiryTimer();
    bindToken(null);
    userRef.current = null;
    setUser(null);
    setStatus('anonymous');
    setNotice('expired');
  }, []);

  /** A session this tab created itself (password or Google sign-in). */
  const startSession = useCallback(
    (token: string, profile: UserSafeResponse) => {
      generation.current += 1; // cancels any token check still in flight
      void storeToken(token);
      applySession(token, profile, null);
    },
    [applySession],
  );

  /**
   * Verify a stored token with the server and, if it is still the newest one,
   * adopt it. Used on page load and when another tab stores a different account.
   * `previous` is the account this tab showed before (null if none).
   */
  const adoptStoredToken = useCallback(
    async (token: string, previous: UserSafeResponse | null) => {
      const gen = ++generation.current;
      try {
        const profile = await getCurrentUserApi(token);
        if (gen !== generation.current) return; // a newer change superseded this check
        const switched = previous !== null && previous.id !== profile.id;
        if (!applySession(token, profile, switched ? 'switched_account' : null)) {
          rejectExpiredDuringCheck(token); // it expired while /users/me was in flight
        }
      } catch (err) {
        if (gen !== generation.current) return;
        bindToken(null);
        if (isTokenRejection(err)) {
          // The token itself is unusable: discard it (only if storage still holds
          // exactly this token) and show the sign-in page.
          void removeStoredTokenIf(token);
          userRef.current = null;
          setUser(null);
          setStatus('anonymous');
          setNotice(err.status === 401 ? 'expired' : null);
          return;
        }
        // Fix 1 - network or server failure: we do not know that the session
        // ended, so keep the stored token and offer Retry instead of a false
        // "signed out" message. `previous` stays in userRef so a later sign-out
        // in another tab, or a successful retry, is reported correctly.
        userRef.current = previous;
        setUser(null);
        setNotice(null);
        setStatus('unreachable');
      }
    },
    [applySession, rejectExpiredDuringCheck],
  );
  adoptRef.current = adoptStoredToken;

  // Restore a stored session on load (survives browser refresh): the stored
  // token is the most recent sign-in in this browser profile.
  useEffect(() => {
    bindToken(null);
    const token = getStoredToken();
    if (!token || isTokenExpired(token)) {
      if (token) void removeStoredTokenIf(token);
      setStatus('anonymous');
      if (token) setNotice('expired');
    } else {
      void adoptStoredToken(token, null);
    }
    return () => {
      generation.current += 1;
      clearExpiryTimer();
      bindToken(null);
    };
  }, [adoptStoredToken]);

  // Another tab changed the shared token (CCMS-01/02). `storage` fires only in
  // the OTHER tabs of this browser profile, never in the tab that wrote.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== TOKEN_KEY) return;
      // Read the live value: several writes may have happened since this event.
      const stored = getStoredToken();
      const current = tokenRef.current;
      // Nothing changed for this tab. (Both null is NOT "unchanged": this tab may
      // be mid-switch, with its token unbound, when the other tab signs out.)
      if (stored !== null && stored === current) return;

      const expired = stored !== null && isTokenExpired(stored);
      if (!stored || expired) {
        // Fix 2: an expired token must not linger in storage (removed only if
        // it is still the stored value).
        if (stored && expired) void removeStoredTokenIf(stored);
        // Signed out (or expired) elsewhere: end this tab too, including a switch
        // still being verified (token unbound, previous user kept). Storage is
        // already empty or not ours, so leave it alone.
        if (current || userRef.current) {
          endSession(expired ? 'expired' : 'signed_out_elsewhere', { clearStorage: false });
        } else {
          // An anonymous tab that was following another tab's sign-in: cancel it.
          generation.current += 1;
          setStatus((s) => (s === 'restoring' || s === 'unreachable' ? 'anonymous' : s));
        }
        return;
      }

      const previous = userRef.current;
      const sub = readTokenSubject(stored);
      if (current && previous && sub !== null && sub === String(previous.id)) {
        // Same account signed in again elsewhere. Fix 3: the JWT payload is only a
        // hint, so verify the replacement with the server before adopting it.
        // This tab keeps its page and its current token while the check runs.
        const gen = ++generation.current;
        void (async () => {
          try {
            const profile = await getCurrentUserApi(stored);
            if (gen !== generation.current) return;
            if (profile.id === previous.id) {
              if (isTokenExpired(stored)) {
                // The replacement expired during verification: the profile's
                // stored token is dead, so end this session too (consistently with
                // every other tab of the profile).
                rejectExpiredDuringCheck(stored);
                return;
              }
              bindToken(stored);
              userRef.current = profile;
              scheduleExpiry(stored);
              setUser(profile);
              return;
            }
            // The server says it is a different account: handle as a switch.
            clearExpiryTimer();
            bindToken(null, true);
            setStatus('restoring');
            void adoptStoredToken(stored, previous);
          } catch (err) {
            if (gen !== generation.current) return;
            if (isTokenRejection(err)) {
              // The replacement is invalid: drop it and end this session too, so
              // every tab of the profile agrees on "signed out".
              void removeStoredTokenIf(stored);
              endSession('expired', { onlyIfToken: current, clearStorage: false });
            }
            // Network/server failure: keep using this tab's current token; the
            // next change or a refresh checks again.
          }
        })();
        return;
      }

      // A different account (or this tab had none). Stop acting as the old
      // account immediately: unbind its token and unmount every page (the
      // guards show the session check), so nothing typed for the old account can
      // be submitted under the new one. Then verify and adopt the new token.
      clearExpiryTimer();
      bindToken(null, true);
      setStatus('restoring');
      void adoptStoredToken(stored, previous);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [adoptStoredToken, endSession, scheduleExpiry]);

  // A 401 ends the session only if the rejected token is still this tab's token
  // (and storage holds no newer token to hand over to).
  useEffect(() => {
    const onUnauthorized = (event: Event) => {
      const token = (event as CustomEvent<UnauthorizedDetail>).detail?.token;
      if (!token) return;
      onCurrentTokenDead(token);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [onCurrentTokenDead]);

  /** Fix 1: re-check the stored session after a network/server failure. */
  const retrySession = useCallback(() => {
    const token = getStoredToken();
    const previous = userRef.current;
    if (!token || isTokenExpired(token)) {
      if (token) void removeStoredTokenIf(token);
      userRef.current = null;
      setStatus('anonymous');
      setNotice(token ? 'expired' : previous ? 'signed_out_elsewhere' : null);
      return;
    }
    setStatus('restoring');
    void adoptStoredToken(token, previous);
  }, [adoptStoredToken]);

  // While unreachable, retry automatically when the browser reports it is online.
  useEffect(() => {
    if (status !== 'unreachable') return;
    window.addEventListener('online', retrySession);
    return () => window.removeEventListener('online', retrySession);
  }, [status, retrySession]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await loginApi(payload);
      startSession(res.access_token, res.user);
      return res.user;
    },
    [startSession],
  );

  const register = useCallback(async (payload: RegisterPayload) => {
    // Deliberately no login here. The registration response is a profile, not a
    // session; the student is sent to the sign-in page to authenticate.
    return registerApi(payload);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    // Open the popup synchronously inside the click handler to avoid popup blockers.
    const width = 500;
    const height = 650;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const popup = window.open(
      'about:blank',
      'ccms_google_signin',
      `width=${width},height=${height},left=${left},top=${top},status=no,menubar=no,toolbar=no`,
    );
    if (!popup) {
      throw new Error('Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.');
    }

    try {
      // PKCE-style proof kept only in memory for this attempt.
      const verifier = generatePkceVerifier();
      const challenge = await generatePkceChallenge(verifier);
      const { authorization_url } = await startGoogleAuthApi(challenge);
      popup.location.href = authorization_url;

      const apiOrigin = new URL(API_BASE_URL).origin;
      const ticket = await new Promise<string>((resolve, reject) => {
        let done = false;
        const cleanup = () => {
          if (done) return;
          done = true;
          window.removeEventListener('message', onMessage);
          window.clearInterval(pollTimer);
          window.clearTimeout(timeoutTimer);
          if (!popup.closed) {
            try {
              popup.close();
            } catch {
              // ignore
            }
          }
        };
        const onMessage = (event: MessageEvent) => {
          if (!isTrustedGoogleMessage(event, popup, apiOrigin, window.location.origin)) return;
          const data = event.data as { type: string; ticket?: unknown; error?: unknown };
          cleanup();
          if (data.type === GOOGLE_MESSAGE_SUCCESS && typeof data.ticket === 'string') {
            resolve(data.ticket);
          } else {
            reject(new Error(typeof data.error === 'string' && data.error ? data.error : 'Google sign-in failed.'));
          }
        };
        window.addEventListener('message', onMessage);
        const pollTimer = window.setInterval(() => {
          if (popup.closed) {
            cleanup();
            reject(new Error('Google sign-in was cancelled because the window was closed.'));
          }
        }, 500);
        const timeoutTimer = window.setTimeout(() => {
          cleanup();
          reject(new Error('Google sign-in timed out. Try again.'));
        }, 300_000);
      });

      // Google sign-in IS authentication, so it opens a session directly.
      const tokenRes = await exchangeGoogleTicketApi(ticket, verifier);
      startSession(tokenRes.access_token, tokenRes.user);
      return tokenRes.user;
    } catch (err) {
      if (!popup.closed) {
        try {
          popup.close();
        } catch {
          // ignore
        }
      }
      throw err;
    }
  }, [startSession]);

  const linkGoogleAccount = useCallback(async () => {
    // Pin the whole linking flow to the account that started it. If another tab
    // switches accounts while the popup is open, the link still completes for
    // this account (the server checks the ticket belongs to it) and this tab's
    // state is only updated if it still shows that account.
    const linkToken = tokenRef.current;
    const linkUserId = userRef.current?.id ?? null;
    if (!linkToken || linkUserId === null) {
      throw new Error('Your session has ended. Sign in again to connect Google.');
    }
    // Open the popup synchronously inside the click handler to avoid popup blockers.
    const width = 500;
    const height = 650;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const popup = window.open(
      'about:blank',
      'ccms_google_link',
      `width=${width},height=${height},left=${left},top=${top},status=no,menubar=no,toolbar=no`,
    );
    if (!popup) {
      throw new Error('Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.');
    }

    try {
      const verifier = generatePkceVerifier();
      const challenge = await generatePkceChallenge(verifier);
      const { authorization_url } = await startGoogleLinkApi(challenge, linkToken);
      popup.location.href = authorization_url;

      const apiOrigin = new URL(API_BASE_URL).origin;
      const ticket = await new Promise<string>((resolve, reject) => {
        let done = false;
        const cleanup = () => {
          if (done) return;
          done = true;
          window.removeEventListener('message', onMessage);
          window.clearInterval(pollTimer);
          window.clearTimeout(timeoutTimer);
          if (!popup.closed) {
            try {
              popup.close();
            } catch {
              // ignore
            }
          }
        };
        const onMessage = (event: MessageEvent) => {
          if (!isTrustedGoogleMessage(event, popup, apiOrigin, window.location.origin)) return;
          const data = event.data as { type: string; ticket?: unknown; error?: unknown };
          cleanup();
          if (
            (data.type === GOOGLE_LINK_MESSAGE_SUCCESS || data.type === GOOGLE_MESSAGE_SUCCESS) &&
            typeof data.ticket === 'string'
          ) {
            resolve(data.ticket);
          } else {
            reject(
              new Error(
                typeof data.error === 'string' && data.error ? data.error : 'Google account linking failed.',
              ),
            );
          }
        };
        window.addEventListener('message', onMessage);
        const pollTimer = window.setInterval(() => {
          if (popup.closed) {
            cleanup();
            reject(new Error('Google account linking was cancelled because the window was closed.'));
          }
        }, 500);
        const timeoutTimer = window.setTimeout(() => {
          cleanup();
          reject(new Error('Google account linking timed out. Try again.'));
        }, 300_000);
      });

      const linkRes = await exchangeGoogleLinkTicketApi(ticket, verifier, linkToken);
      if (tokenRef.current === linkToken && linkRes.user.id === linkUserId) {
        userRef.current = linkRes.user;
        setUser(linkRes.user);
      }
      return linkRes.user;
    } catch (err) {
      if (!popup.closed) {
        try {
          popup.close();
        } catch {
          // ignore
        }
      }
      throw err;
    }
  }, []);

  const logout = useCallback((reason: SessionNotice = 'signed_out') => endSession(reason), [endSession]);

  const refreshProfile = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return;
    const profile = await getCurrentUserApi(token);
    // Ignore the result if the session changed while the request was in flight.
    if (tokenRef.current !== token || (userRef.current && userRef.current.id !== profile.id)) return;
    userRef.current = profile;
    setUser(profile);
  }, []);

  const updateProfile = useCallback(async (changes: { name: string }) => {
    const token = tokenRef.current;
    const owner = userRef.current;
    if (!token || !owner) throw new StaleSessionError();
    const profile = await updateMyProfileApi(changes, token);
    // Apply only to the account that made the change (also after a same-account
    // token replacement); a different account in this tab never sees it.
    if (!userRef.current || userRef.current.id !== profile.id || profile.id !== owner.id) {
      throw new StaleSessionError();
    }
    userRef.current = profile;
    setUser(profile);
    return profile;
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      notice,
      clearNotice,
      login,
      loginWithGoogle,
      linkGoogleAccount,
      register,
      logout,
      refreshProfile,
      updateProfile,
      retrySession,
    }),
    [status, user, notice, clearNotice, login, loginWithGoogle, linkGoogleAccount, register, logout, refreshProfile, updateProfile, retrySession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
