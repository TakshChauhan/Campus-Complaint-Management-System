import { SlowServerHint } from '../components/SlowServerHint';
import React from 'react';
import { homePathForRole, useAuth } from '../context/AuthContext';
import { Navigate, useLocation } from '../lib/router';
import { postLoginPath } from '../lib/access';
import { UserRole } from '../types';
import { AppShell } from '../layouts/AppShell';
import { Button, ButtonLink, EmptyState, Spinner } from '../components/ui';

/** Full-screen placeholder while a stored session is being verified (prevents protected-content flashes). */
export function SessionLoading() {
  return (
    <div className="session-loading" role="status" aria-live="polite">
      <Spinner size={28} />
      <span>Checking your session…</span>
      <SlowServerHint />
    </div>
  );
}

/**
 * The stored session could not be checked because the server or network failed.
 * The sign-in is kept on this device; nothing is shown until it is confirmed.
 */
export function SessionUnavailable() {
  const { retrySession } = useAuth();
  return (
    <div className="session-loading" role="alert">
      <p>We couldn't reach CCMS to confirm your session. You are still signed in on this device.</p>
      <Button onClick={retrySession}>Retry</Button>
    </div>
  );
}

/**
 * Renders children only for an authenticated user whose role is allowed.
 * - Anonymous users go to /login with the requested path remembered.
 * - Wrong-role users see an explanation (the API enforces the same rule server-side).
 */
export function RequireAuth({ roles, children }: { roles?: UserRole[]; children: React.ReactNode }) {
  const { status, user, notice } = useAuth();
  const location = useLocation();

  if (status === 'restoring') return <SessionLoading />;
  if (status === 'unreachable') return <SessionUnavailable />;
  if (status !== 'authenticated' || !user) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ from }} />;
  }
  // Another tab switched this browser to an account that cannot use this page:
  // go to that account's overview instead of showing an access error.
  if (roles && !roles.includes(user.role) && notice === 'switched_account') {
    return <Navigate to={homePathForRole(user.role)} />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <AppShell>
        <EmptyState
          icon="shield"
          title="This page isn't available for your account"
          action={<ButtonLink to={homePathForRole(user.role)}>Go to your overview</ButtonLink>}
        >
          Your role doesn't include access to this page. If you think that's wrong, contact the CCMS administrator.
        </EmptyState>
      </AppShell>
    );
  }
  // Keyed by account: whenever the signed-in user changes (also within the same
  // role), the protected page is remounted, so no state of the previous account's
  // page (form input, loaded lists, filters) survives the switch.
  return (
    <AppShell>
      <React.Fragment key={user.id}>{children}</React.Fragment>
    </AppShell>
  );
}

/** Sign-in / registration pages: an already signed-in user is sent to their overview. */
export function PublicOnly({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'restoring') return <SessionLoading />;
  if (status === 'unreachable') return <SessionUnavailable />;
  if (status === 'authenticated' && user) {
    const from = (location.state as { from?: unknown } | null)?.from;
    return <Navigate to={postLoginPath(from, user.role, homePathForRole(user.role))} />;
  }
  return <>{children}</>;
}
