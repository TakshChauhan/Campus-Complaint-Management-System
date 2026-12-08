import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from '../lib/router';
import { ApiClientError, errorMessage, fieldFromLoc } from '../api/client';
import {
  registerStaffApi,
  StaffSignupAccountType,
  StaffSignupOptions,
} from '../api/auth';
import { Alert, Button, PasswordField, SelectField, TextField } from './ui';
import { LIMITS } from '../lib/config';
import { domainList, Errors as AccountErrors, FieldName as AccountField, validate as validateAccount } from '../pages/registerValidation';

export const STAFF_SIGNUP_SUCCESS_MESSAGE = 'Account created. You can sign in now.';

type Field = AccountField | 'code' | 'department' | 'hostel' | 'pair' | 'floor';
type Errors = Partial<Record<Field, string>>;

interface Values {
  name: string;
  email: string;
  password: string;
  confirm: string;
  code: string;
  department: string;
  hostel: string;
  pair: string;
  floor: string;
}

const EMPTY: Values = { name: '', email: '', password: '', confirm: '', code: '', department: '', hostel: '', pair: '', floor: '' };

function validate(values: Values, kind: StaffSignupAccountType): Errors {
  const errors: Errors = { ...(validateAccount(values) as AccountErrors) };
  if (!values.code.trim()) errors.code = 'Enter the sign-up code from the admin.';
  if (kind === 'staff') {
    if (!values.department) errors.department = 'Choose your department.';
  } else {
    if (!values.hostel) errors.hostel = 'Choose your hostel.';
    else if (!values.pair) errors.pair = 'Choose your wing pair.';
    else if (!values.floor) errors.floor = 'Choose your floor.';
  }
  return errors;
}

/**
 * Staff tab of the sign-up page. Department staff choose their department (Hostel staff get
 * their hostels from the admin later). HMC members choose hostel, wing pair and floor.
 * The admin's code for that kind of account replaces email verification.
 */
export function StaffSignupForm({ loadOptions }: { loadOptions: () => Promise<StaffSignupOptions> }) {
  const navigate = useNavigate();
  const [options, setOptions] = useState<StaffSignupOptions | null>(null);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState<StaffSignupAccountType>('staff');
  const [values, setValues] = useState<Values>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    loadOptions()
      .then((o) => {
        if (!active) return;
        if (!o) throw new Error("Could not read sign-up options. Please retry.");
        setOptions(o);
        if (!o.staff_signup_open && o.hmc_signup_open) setKind('hmc');
      })
      .catch((err) => active && setLoadError(errorMessage(err, 'Could not load the sign-up form. Try again.')));
    return () => { active = false; };
  }, [loadOptions, optionsAttempt]);

  const hostel = useMemo(
    () => options?.hostels.find((h) => String(h.hostel_id) === values.hostel) ?? null,
    [options, values.hostel],
  );
  const pair = hostel?.wing_pairs.find((p) => p.label === values.pair) ?? null;
  const selectedDepartment = options?.departments.find((d) => String(d.id) === values.department) ?? null;

  const clientErrors = validate(values, kind);
  const visibleError = (field: Field) =>
    serverErrors[field] ?? ((touched[field] || submitted) ? clientErrors[field] : undefined);

  const set = (field: Field, value: string) => {
    setValues((v) => {
      const next = { ...v, [field]: value };
      if (field === 'hostel') { next.pair = ''; next.floor = ''; }
      if (field === 'pair') next.floor = '';
      return next;
    });
    if (serverErrors[field]) setServerErrors((s) => ({ ...s, [field]: undefined }));
  };
  const onInput = (field: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(field, e.target.value);
  const blur = (field: Field) => () => setTouched((t) => ({ ...t, [field]: true }));

  const chooseKind = (next: StaffSignupAccountType) => {
    setKind(next);
    setServerErrors({});
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current || !options) return;
    setSubmitted(true);
    setFormError(null);
    if (Object.keys(clientErrors).length > 0) return;

    inFlight.current = true;
    setSubmitting(true);
    const email = values.email.trim().toLowerCase();
    try {
      await registerStaffApi({
        name: values.name.trim(),
        email,
        password: values.password,
        account_type: kind,
        signup_code: values.code.trim(),
        ...(kind === 'staff' ? { department_id: Number(values.department) } : { hmc_group_id: Number(values.floor) }),
      });
      navigate('/login', { replace: true, state: { registeredEmail: email, flash: STAFF_SIGNUP_SUCCESS_MESSAGE } });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403) {
        setServerErrors({ code: 'This code is not valid. Ask the admin for the current code.' });
      } else if (err instanceof ApiClientError && err.status === 409) {
        setServerErrors({ email: 'An account with this email already exists. Sign in instead.' });
      } else if (err instanceof ApiClientError && err.validationErrors?.length) {
        const mapped: Errors = {};
        for (const item of err.validationErrors) {
          const f = fieldFromLoc(item.field);
          if (f === 'name' || f === 'email' || f === 'password') mapped[f] = item.message;
        }
        if (Object.keys(mapped).length) setServerErrors(mapped);
        else setFormError(err.message);
      } else {
        setFormError(errorMessage(err, 'Sign-up failed. Try again.'));
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const heading = (
    <>
      <h1 className="auth-title">Create an account</h1>
      <p className="auth-lede">For department staff and HMC members. You need the sign-up code from the admin.</p>
    </>
  );

  if (options && !options.staff_signup_open && !options.hmc_signup_open) {
    return <>{heading}<Alert tone="info">Staff sign-up is closed right now. Ask the admin to open it.</Alert></>;
  }

  return (
    <>
      {heading}
      {loadError ? (
        <Alert tone="error" action={<Button type="button" onClick={() => {
          setLoadError(null);
          setOptionsAttempt((attempt) => attempt + 1);
        }}>Retry</Button>}>{loadError}</Alert>
      ) : !options ? <p className="auth-lede" role="status">Loading sign-up options…</p> : null}
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {formError ? <Alert tone="error">{formError}</Alert> : null}

        <fieldset className="signup-kind" disabled={submitting}>
          <legend>I am</legend>
          <label className={kind === 'staff' ? 'is-active' : undefined}>
            <input
              type="radio"
              name="account-type"
              value="staff"
              checked={kind === 'staff'}
              onChange={() => chooseKind('staff')}
              disabled={!options?.staff_signup_open}
            />
            Department staff
          </label>
          <label className={kind === 'hmc' ? 'is-active' : undefined}>
            <input
              type="radio"
              name="account-type"
              value="hmc"
              checked={kind === 'hmc'}
              onChange={() => chooseKind('hmc')}
              disabled={!options?.hmc_signup_open}
            />
            HMC member
          </label>
        </fieldset>

        <TextField
          label="Full name"
          name="name"
          autoComplete="name"
          value={values.name}
          onChange={onInput('name')}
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
          value={values.email}
          onChange={onInput('email')}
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
          onChange={onInput('password')}
          onBlur={blur('password')}
          error={visibleError('password')}
          hint="At least 8 characters."
          required
          disabled={submitting}
        />
        <PasswordField
          label="Confirm password"
          name="confirm-password"
          autoComplete="new-password"
          value={values.confirm}
          onChange={onInput('confirm')}
          onBlur={blur('confirm')}
          error={visibleError('confirm')}
          required
          disabled={submitting}
        />

        {kind === 'staff' ? (
          <SelectField
            label="Department"
            name="department"
            value={values.department}
            onChange={onInput('department')}
            onBlur={blur('department')}
            error={visibleError('department')}
            hint={selectedDepartment?.name === 'Hostel' ? 'The admin assigns your hostel after you sign up.' : undefined}
            required
            disabled={submitting || !options}
          >
            <option value="">Choose a department</option>
            {options?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </SelectField>
        ) : (
          <>
            <SelectField
              label="Hostel"
              name="hostel"
              value={values.hostel}
              onChange={onInput('hostel')}
              onBlur={blur('hostel')}
              error={visibleError('hostel')}
              required
              disabled={submitting}
            >
              <option value="">Choose a hostel</option>
              {options?.hostels.map((h) => <option key={h.hostel_id} value={h.hostel_id}>{h.hostel_name}</option>)}
            </SelectField>
            <SelectField
              label="Wing pair"
              name="wing-pair"
              value={values.pair}
              onChange={onInput('pair')}
              onBlur={blur('pair')}
              error={visibleError('pair')}
              required
              disabled={submitting || !hostel}
            >
              <option value="">{hostel ? 'Choose a wing pair' : 'Choose a hostel first'}</option>
              {hostel?.wing_pairs.map((p) => <option key={p.label} value={p.label}>Wings {p.label}</option>)}
            </SelectField>
            <SelectField
              label="Floor"
              name="floor"
              value={values.floor}
              onChange={onInput('floor')}
              onBlur={blur('floor')}
              error={visibleError('floor')}
              required
              disabled={submitting || !pair}
            >
              <option value="">{pair ? 'Choose a floor' : 'Choose a wing pair first'}</option>
              {pair?.floors.map((f) => <option key={f.hmc_group_id} value={f.hmc_group_id}>{f.floor_name}</option>)}
            </SelectField>
          </>
        )}

        <TextField
          label="Sign-up code"
          name="signup-code"
          autoComplete="off"
          spellCheck={false}
          value={values.code}
          onChange={onInput('code')}
          onBlur={blur('code')}
          error={visibleError('code')}
          hint={kind === 'staff' ? 'The staff code from the admin.' : 'The HMC code from the admin.'}
          maxLength={40}
          required
          disabled={submitting}
        />

        <Button type="submit" block loading={submitting} disabled={!options || submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </>
  );
}
