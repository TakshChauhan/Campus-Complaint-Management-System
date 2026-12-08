import { getStaffSignupOptionsApi, StaffSignupOptions } from '../api/auth';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthLayout } from '../layouts/AuthLayout';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate } from '../lib/router';
import { ApiClientError, errorMessage, fieldFromLoc } from '../api/client';
import { Alert, Button, Icon, PasswordField, TextField } from '../components/ui';
import { LIMITS } from '../lib/config';
import { byteLength, domainList, Errors, FieldName, validate } from './registerValidation';
import { StaffSignupForm } from '../components/StaffSignupForm';
import { useDocumentTitle } from '../hooks/useMediaState';

export const REGISTRATION_SUCCESS_MESSAGE = 'Account created! Check your inbox for the verification link. After verifying your email, you can sign in.';

function StudentSignupForm() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<FieldName, string>>({ name: '', email: '', password: '', confirm: '' });
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const clientErrors = validate(values);
  const visibleError = (field: FieldName) =>
    serverErrors[field] ?? ((touched[field] || submitted) ? clientErrors[field] : undefined);

  const update = (field: FieldName) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
    if (serverErrors[field]) setServerErrors((s) => ({ ...s, [field]: undefined }));
  };
  const blur = (field: FieldName) => () => setTouched((t) => ({ ...t, [field]: true }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    setSubmitted(true);
    setFormError(null);
    if (Object.keys(clientErrors).length > 0) return;

    inFlight.current = true;
    setSubmitting(true);
    const email = values.email.trim().toLowerCase();
    try {
      await register({ name: values.name.trim(), email, password: values.password });
      // Registration does not sign the student in. Send them to sign in, with the email prefilled.
      navigate('/login', { replace: true, state: { registeredEmail: email, flash: REGISTRATION_SUCCESS_MESSAGE } });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 502 && err.message.toLowerCase().includes('account created')) {
        // Account was persisted, but mail delivery failed. Let them request a new
        // link instead of retrying /register and getting a duplicate-email error.
        navigate('/resend-verification', { replace: true, state: {
          registeredEmail: email,
          flash: 'Your account was created, but the verification email could not be delivered. Please request another link.',
        } });
      } else if (err instanceof ApiClientError && err.status === 409) {
        setServerErrors({ email: 'An account with this email already exists. Sign in instead.' });
      } else if (err instanceof ApiClientError && err.validationErrors?.length) {
        const mapped: Errors = {};
        for (const item of err.validationErrors) {
          const field = fieldFromLoc(item.field) as FieldName;
          if (field === 'name' || field === 'email' || field === 'password') mapped[field] = item.message;
        }
        if (Object.keys(mapped).length) setServerErrors(mapped);
        else setFormError(err.message);
      } else {
        setFormError(errorMessage(err, 'Registration failed. Try again.'));
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const pw = values.password;
  const rules = [
    { met: pw.length >= LIMITS.passwordMin, text: 'At least 8 characters' },
    { met: pw.length > 0 && byteLength(pw) <= LIMITS.passwordMaxBytes && !!pw.trim(), text: 'No more than 72 characters, not only spaces' },
  ];

  return (
    <>
      <h1 className="auth-title">Create an account</h1>
      <p className="auth-lede">Students register with their university email. We'll email a verification link before you can sign in.</p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {formError ? <Alert tone="error">{formError}</Alert> : null}

        <TextField
          label="Full name"
          name="name"
          autoComplete="name"
          placeholder="Aarav Patel"
          value={values.name}
          onChange={update('name')}
          onBlur={blur('name')}
          error={visibleError('name')}
          maxLength={LIMITS.nameMax}
          required
          disabled={submitting}
        />
        <TextField
          label="University email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="202401001@dau.ac.in"
          value={values.email}
          onChange={update('email')}
          onBlur={blur('email')}
          error={visibleError('email')}
          hint={`Must end in ${domainList}.`}
          required
          disabled={submitting}
        />
        <PasswordField
          label="Password"
          name="new-password"
          autoComplete="new-password"
          value={values.password}
          onChange={update('password')}
          onBlur={blur('password')}
          error={visibleError('password')}
          hint="A short phrase is easier to remember and harder to guess than a single word."
          required
          disabled={submitting}
        />
        <ul className="password-rules" aria-label="Password requirements">
          {rules.map((rule) => (
            <li key={rule.text} className={rule.met ? 'is-met' : undefined}>
              <Icon name={rule.met ? 'check' : 'info'} size={14} />
              <span>{rule.text}</span>
              <span className="visually-hidden">{rule.met ? '(met)' : '(not met yet)'}</span>
            </li>
          ))}
        </ul>
        <PasswordField
          label="Confirm password"
          name="confirm-password"
          autoComplete="new-password"
          value={values.confirm}
          onChange={update('confirm')}
          onBlur={blur('confirm')}
          error={visibleError('confirm')}
          required
          disabled={submitting}
        />

        <Button type="submit" block loading={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

    </>
  );
}

type SignupTab = 'student' | 'staff';

/** Sign-up page with a Student / Staff tab. Signing in is the same for everyone. */
export default function RegisterPage() {
  useDocumentTitle('Create account');
  const [tab, setTab] = useState<SignupTab>(() =>
    new URLSearchParams(window.location.search).get('as') === 'staff' ? 'staff' : 'student');
  // Share only unfinished work. Re-entering after a response must check current admin settings.
  const pending = useRef<{ controller: AbortController; promise: Promise<StaffSignupOptions> } | null>(null);
  useEffect(() => () => {
    pending.current?.controller.abort();
    pending.current = null;
  }, []);
  const loadOptions = useCallback(() => {
    if (pending.current) return pending.current.promise;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 75_000);
    const promise = getStaffSignupOptionsApi(controller.signal)
      .catch(error => {
        if (controller.signal.aborted) throw new Error('Loading sign-up options timed out. Please retry.');
        throw error;
      })
      .finally(() => {
        clearTimeout(timer);
        if (pending.current?.controller === controller) pending.current = null;
      });
    pending.current = { controller, promise };
    return promise;
  }, []);

  const tabs: { id: SignupTab; label: string }[] = [
    { id: 'student', label: 'Student' },
    { id: 'staff', label: 'Staff / HMC' },
  ];
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next: SignupTab = tab === 'student' ? 'staff' : 'student';
    setTab(next);
    document.getElementById(`signup-tab-${next}`)?.focus();
  };

  return (
    <AuthLayout centered>
      <div className="signup-tabs" role="tablist" aria-label="Account type">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`signup-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls="signup-panel"
            tabIndex={tab === t.id ? 0 : -1}
            className={`signup-tab${tab === t.id ? ' is-active' : ''}`}
            onClick={() => setTab(t.id)}
            onKeyDown={onKey}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id="signup-panel" role="tabpanel" aria-labelledby={`signup-tab-${tab}`}>
        {tab === 'student' ? <StudentSignupForm /> : <StaffSignupForm loadOptions={loadOptions} />}
      </div>

      <p className="auth-switch">
        Already registered? <Link to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
