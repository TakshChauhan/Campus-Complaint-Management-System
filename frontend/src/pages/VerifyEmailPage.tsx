import React, { useState } from 'react';
import { verifyEmailApi } from '../api/auth';
import { errorMessage } from '../api/client';
import { Alert, Button, PasswordField } from '../components/ui';
import { AuthLayout } from '../layouts/AuthLayout';
import { Link, useLocation, useNavigate } from '../lib/router';
import { useDocumentTitle } from '../hooks/useMediaState';

/**
 * The one-time email token is only sent to our own API, never used as a JWT.
 *
 * CCMS-09: nothing is verified on page load. The student must also enter the
 * password they chose at registration, so a link opened by the inbox owner
 * cannot activate an account that someone else registered with their address.
 * The backend enforces this; a wrong password leaves the link usable.
 */
export default function VerifyEmailPage() {
  useDocumentTitle('Verify email');
  const { search } = useLocation();
  const navigate = useNavigate();
  const token = new URLSearchParams(search).get('token')?.trim() ?? '';
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState<{ message: string; email: string | null } | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!password) {
      setError('Enter the password you chose when you registered.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await verifyEmailApi(token, password);
      setVerified({ message: result.message, email: result.email ?? null });
      setPassword('');
      // Remove the consumed token from the browser URL without navigation.
      window.history.replaceState(window.history.state, '', '/verify-email');
    } catch (err) {
      setError(errorMessage(err, 'Unable to verify your email. Request a new link.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <h1 className="auth-title">Email verification</h1>
      <p className="auth-lede">Confirm your university email to activate your CCMS account.</p>
      {!token ? (
        <div className="auth-form">
          <Alert tone="error">This link does not contain a verification token. Request a new email.</Alert>
          <Link to="/resend-verification">Request another verification email</Link>
        </div>
      ) : verified ? (
        <div className="auth-form">
          <Alert tone="success">{verified.message}{verified.email ? ` (${verified.email})` : ''}</Alert>
          <Button
            type="button"
            block
            onClick={() => navigate('/login', { replace: true, state: { registeredEmail: verified.email ?? undefined } })}
          >
            Continue to sign in
          </Button>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <Alert tone="info">Enter the password you chose when you registered to finish verifying.</Alert>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <PasswordField
            label="Registration password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            disabled={busy}
          />
          <Button type="submit" block loading={busy} disabled={busy}>
            {busy ? 'Verifying…' : 'Verify email'}
          </Button>
          <p className="auth-switch">
            Didn&apos;t register this account? Someone may have used your address.{' '}
            <Link to="/forgot-password">Use Forgot password to secure it</Link>.
          </p>
          <Link to="/resend-verification">Request another verification email</Link>
        </form>
      )}
      <p className="auth-switch"><Link to="/login">Back to sign in</Link></p>
    </AuthLayout>
  );
}
