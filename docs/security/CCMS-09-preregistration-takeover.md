# CCMS-09: Pre-registration account takeover (fixed)

## What the problem was

Before this fix, anyone could register a student's `@dau.ac.in` address with their own password. The real student's own registration then returned `409`. When the student used *Resend verification* and clicked the link in their inbox, the account was activated **with the stranger's password**, and the stranger could sign in.

Reproduced on `main` at `97624d5` through the real API, on a local test database (`tests/test_ccms09_preregistration_takeover.py`, all 5 tests fail before the fix).

## What changed

- `POST /api/v1/auth/verify-email` now needs `{"token", "password"}`. The password must match the one chosen at registration. The check runs on the backend.
- A missing password (`422`) or a wrong one (`400`) never consumes the token and never activates the account.
- The verify page no longer verifies on load. The student enters their password and submits.
- A password reset now also voids every outstanding verification link and records `email_verified_at`.
- Verification takes the same account row lock as password reset and change, so concurrent attempts run one at a time per account. PostgreSQL race tests cover this in `tests/test_postgresql_verification_races.py`.
- Unchanged: token expiry, single use, rate limiting, Google sign-in, Staff/HMC sign-up (those accounts are created verified) and legacy accounts.

## How an owner reclaims a hijacked registration

Use **Forgot password** on the sign-in page. The reset link goes to the owner's inbox. Resetting:

- sets the owner's password and marks the email verified;
- voids all old verification and reset links, so the stranger's password and links stop working;
- revokes any existing sessions.

The stranger may have set a different display name. The owner can change it on the Profile page.

## Accounts verified before this fix

The server cannot reliably tell which verified accounts were hijacked. A rejected `409` registration was never logged, and a hijacked account looks like a normal one. No data was changed automatically.

Recommended steps, in order:

1. **Tell students** (one message on the class or hostel group): *"If you cannot sign in to CCMS with the password you chose, or your account shows a name that is not yours, use Forgot password on the sign-in page."* A reset also signs out every other session on that account.
2. **Optional review by an admin**, read-only, on Supabase. List self-registered student accounts that were verified through an email link, then look for names that do not belong to the address owner:

   ```sql
   SELECT u.id, u.email, u.name, u.created_at, u.email_verified_at
   FROM users u
   WHERE u.role = 'student'
     AND u.email_verification_required = true
     AND u.email_verified = true
   ORDER BY u.created_at;
   ```

3. For any account a student reports, they reset the password themselves. If the student can no longer reach their inbox, an admin deactivates the account (`is_active = false`) and recreates it after confirming the student's identity in person.
