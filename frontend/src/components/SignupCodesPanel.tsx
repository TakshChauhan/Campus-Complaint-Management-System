import { useCallback, useEffect, useState } from 'react';

import { errorMessage } from '../api/client';
import {
  disableSignupCodeApi,
  generateSignupCodeApi,
  getSignupCodesApi,
  type SignupCodeIssued,
  type SignupCodeKind,
  type SignupCodeStatus,
} from '../api/admin';
import { formatDateTime } from '../lib/format';
import { Alert, Button, Panel, Skeleton } from './ui';

const KIND_LABEL: Record<SignupCodeKind, string> = { staff: 'Department staff', hmc: 'HMC members' };

/**
 * Admin: one shared sign-up code for department staff and one for HMC members.
 * The code is shown once, right after it is generated; only a hash is stored.
 */
export function SignupCodesPanel() {
  const [codes, setCodes] = useState<SignupCodeStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<SignupCodeIssued | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setCodes(await getSignupCodesApi());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setActionError(null);
    setMessage(null);
    try {
      await action();
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const generate = (kind: SignupCodeKind) =>
    run(`gen-${kind}`, async () => {
      setIssued(await generateSignupCodeApi(kind));
    });
  const disable = (kind: SignupCodeKind) =>
    run(`off-${kind}`, async () => {
      await disableSignupCodeApi(kind);
      if (issued?.account_type === kind) setIssued(null);
      setMessage(`${KIND_LABEL[kind]} sign-up is off. No code works until you generate a new one.`);
    });

  return (
    <Panel title="Staff sign-up codes">
      <p className="muted-note">
        Staff and HMC members create their own account on the <strong>Staff</strong> tab of the sign-up page with
        this code. Generating a new code stops the old one. Hostel staff get their hostels on this page after they
        sign up.
      </p>
      {error ? <Alert tone="error" title="Couldn't load sign-up codes">{error}</Alert> : null}
      {actionError ? <Alert tone="error">{actionError}</Alert> : null}
      {message ? <Alert tone="success">{message}</Alert> : null}
      {issued ? (
        <Alert tone="success" title={`New code: ${KIND_LABEL[issued.account_type]}`}>
          <code className="signup-code" aria-label={`${KIND_LABEL[issued.account_type]} sign-up code`}>{issued.code}</code>
          <span className="signup-code-note">Copy it now. It will not be shown again.</span>
        </Alert>
      ) : null}
      {codes === null && !error ? <Skeleton height={22} /> : null}
      {codes ? (
        <ul className="signup-code-list">
          {codes.map((c) => (
            <li key={c.account_type}>
              <div>
                <strong>{KIND_LABEL[c.account_type]}</strong>
                <span className="muted-note">
                  {c.active
                    ? `On · code made ${formatDateTime(c.created_at)}${c.created_by_name ? ` by ${c.created_by_name}` : ''}`
                    : 'Off · no code'}
                </span>
              </div>
              <div className="signup-code-actions">
                <Button
                  size="sm"
                  onClick={() => generate(c.account_type)}
                  loading={busy === `gen-${c.account_type}`}
                  disabled={busy !== null}
                  aria-label={`${c.active ? 'Generate new' : 'Generate'} code for ${KIND_LABEL[c.account_type].toLowerCase()}`}
                >
                  {c.active ? 'New code' : 'Generate code'}
                </Button>
                {c.active ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => disable(c.account_type)}
                    loading={busy === `off-${c.account_type}`}
                    disabled={busy !== null}
                    aria-label={`Turn off ${KIND_LABEL[c.account_type].toLowerCase()} sign-up`}
                  >
                    Turn off
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
