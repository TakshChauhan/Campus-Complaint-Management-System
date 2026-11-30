import React, { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

// RequireAuth in isolation: the auth state is driven directly, so the user can
// change while status stays 'authenticated' (no 'restoring' step in between).
let authValue: Record<string, unknown> = {};
vi.mock('../context/AuthContext', () => ({
  useAuth: () => authValue,
  homePathForRole: () => '/dashboard',
}));
vi.mock('../layouts/AppShell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));

import { RequireAuth } from '../routes/guards';
import { RouterProvider } from '../lib/router';

const student = (id: number, name: string) => ({ id, full_name: name, role: 'student', email: `${id}@x.test` });

function Draft() {
  const [text, setText] = useState('');
  return <input aria-label="draft" value={text} onChange={(e) => setText(e.target.value)} />;
}

function Harness() {
  return (
    <RouterProvider>
      <RequireAuth roles={['student' as never]}>
        <Draft />
      </RequireAuth>
    </RouterProvider>
  );
}

describe('RequireAuth remounts the protected page when the account changes', () => {
  it('same role, no restoring step: student A → student B clears page state; same user keeps it', async () => {
    const user = userEvent.setup();
    authValue = { status: 'authenticated', user: student(11, 'A'), notice: null };
    const view = render(<Harness />);
    await user.type(screen.getByLabelText('draft'), 'typed by A');
    expect(screen.getByLabelText('draft')).toHaveValue('typed by A');

    // Same user, new profile object (e.g. a refreshed profile): state is kept.
    authValue = { status: 'authenticated', user: student(11, 'A (refreshed)'), notice: null };
    act(() => view.rerender(<Harness />));
    expect(screen.getByLabelText('draft')).toHaveValue('typed by A');

    // Different account of the same role: the page is remounted, nothing of A's draft survives.
    authValue = { status: 'authenticated', user: student(12, 'B'), notice: 'switched_account' };
    act(() => view.rerender(<Harness />));
    expect(screen.getByLabelText('draft')).toHaveValue('');
  });
});
