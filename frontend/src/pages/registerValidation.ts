import { ALLOWED_EMAIL_DOMAINS, EMAIL_PATTERN, isAllowedEmailDomain, LIMITS } from '../lib/config';

/** Shared by the student and the staff sign-up forms. */
export type FieldName = 'name' | 'email' | 'password' | 'confirm';
export type Errors = Partial<Record<FieldName, string>>;

export const byteLength = (s: string) => new TextEncoder().encode(s).length;
export const domainList = ALLOWED_EMAIL_DOMAINS.map((d) => `@${d}`).join(' or ');

export function validate(values: Record<FieldName, string>): Errors {
  const errors: Errors = {};
  const name = values.name.trim();
  if (name.length < LIMITS.nameMin) errors.name = 'Enter your full name (at least 2 characters).';
  else if (name.length > LIMITS.nameMax) errors.name = 'Name can be at most 100 characters.';

  const email = values.email.trim();
  if (!email) errors.email = 'Enter your university email.';
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'Enter a valid email address.';
  else if (!isAllowedEmailDomain(email)) errors.email = `Use your university email ending in ${domainList}.`;

  if (values.password.length < LIMITS.passwordMin) errors.password = 'Use at least 8 characters.';
  else if (!values.password.trim()) errors.password = "Password can't be only spaces.";
  else if (byteLength(values.password) > LIMITS.passwordMaxBytes) errors.password = 'Password is too long (72 bytes maximum).';

  if (!values.confirm) errors.confirm = 'Re-enter your password.';
  else if (values.confirm !== values.password) errors.confirm = "Passwords don't match.";
  return errors;
}
