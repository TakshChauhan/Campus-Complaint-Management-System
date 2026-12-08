import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { mockApi } from './mockApi';

function visit(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

describe('verification links', () => {
  it('does not verify on page load; submits the token with the registration password', async () => {
    const mock = mockApi({
      'POST /api/v1/auth/verify-email': (req) => {
        expect(req.body).toEqual({ token: 'one-use-token', password: 'MyPassword1!' });
        return { body: { message: 'Your email address has been verified successfully.', email: 'new@dau.ac.in' } };
      },
    });
    visit('/verify-email?token=one-use-token');
    const field = await screen.findByLabelText(/registration password/i);
    expect(mock.callsTo('POST /api/v1/auth/verify-email')).toHaveLength(0);

    await userEvent.type(field, 'MyPassword1!');
    await userEvent.click(screen.getByRole('button', { name: /verify email/i }));
    expect(await screen.findByText(/verified successfully/i)).toBeInTheDocument();
    expect(mock.callsTo('POST /api/v1/auth/verify-email')).toHaveLength(1);
    expect(window.location.search).toBe('');
    expect(screen.getByRole('button', { name: /continue to sign in/i })).toBeInTheDocument();
  });

  it('keeps the form after a wrong password so the same link can be retried', async () => {
    let attempts = 0;
    const mock = mockApi({
      'POST /api/v1/auth/verify-email': () => {
        attempts += 1;
        return attempts === 1
          ? { status: 400, body: { detail: 'That password does not match the one used to register this account.' } }
          : { body: { message: 'Your email address has been verified successfully.', email: 'new@dau.ac.in' } };
      },
    });
    visit('/verify-email?token=one-use-token');
    const field = await screen.findByLabelText(/registration password/i);
    await userEvent.type(field, 'WrongPass1!');
    await userEvent.click(screen.getByRole('button', { name: /verify email/i }));
    expect(await screen.findByText(/does not match/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /forgot password/i })).toBeInTheDocument();
    expect(window.location.search).toBe('?token=one-use-token');

    await userEvent.clear(field);
    await userEvent.type(field, 'RightPass1!');
    await userEvent.click(screen.getByRole('button', { name: /verify email/i }));
    expect(await screen.findByText(/verified successfully/i)).toBeInTheDocument();
    expect(mock.callsTo('POST /api/v1/auth/verify-email')).toHaveLength(2);
  });

  it('does not call the API without a password', async () => {
    const mock = mockApi({});
    visit('/verify-email?token=one-use-token');
    await userEvent.click(await screen.findByRole('button', { name: /verify email/i }));
    // The info line and the validation error both ask for the password.
    expect(await screen.findAllByText(/enter the password you chose/i)).toHaveLength(2);
    expect(mock.calls).toHaveLength(0);
  });

  it('requires a token and does not call the API if it is missing', async () => {
    const mock = mockApi({});
    visit('/verify-email');
    expect(await screen.findByText(/does not contain a verification token/i)).toBeInTheDocument();
    expect(mock.calls).toHaveLength(0);
  });

  it('allows resending a verification email and never treats the response as a session', async () => {
    const mock = mockApi({
      'POST /api/v1/auth/resend-verification': (req) => {
        expect(req.body).toEqual({ email: 'student@dau.ac.in' });
        return { body: { message: 'If an account exists and requires verification, a new link has been sent.' } };
      },
    });
    const user = userEvent.setup();
    visit('/resend-verification');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    await user.type(screen.getByLabelText(/university email/i), 'student@dau.ac.in');
    await user.click(screen.getByRole('button', { name: /send verification email/i }));
    await waitFor(() => expect(mock.callsTo('POST /api/v1/auth/resend-verification')).toHaveLength(1));
    expect(await screen.findByText(/a new link has been sent/i)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/resend-verification');
  });
});
