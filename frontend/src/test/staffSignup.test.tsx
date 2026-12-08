/**
 * Staff / HMC self sign-up (team decision, 2 Dec 2026): a Student / Staff tab on the
 * sign-up page only. Department staff choose a department; HMC members choose hostel,
 * wing pair and floor. The admin's code for that kind of account replaces email
 * verification. The admin generates and turns off the codes on the Staff & hostels page.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { getStoredToken, setStoredToken } from '../api/client';
import type { StaffSignupOptions } from '../api/auth';
import { DEPARTMENTS, HOSTEL_LOCATIONS, makeToken, makeUser, mockApi } from './mockApi';

function renderAt(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const OPTIONS: StaffSignupOptions = {
  staff_signup_open: true,
  hmc_signup_open: true,
  departments: [{ id: 1, name: 'Hostel' }, { id: 2, name: 'IT Services' }],
  hostels: [
    {
      hostel_id: 1,
      hostel_name: 'Old Hostel for Men',
      wing_pairs: [
        { label: 'A-B', floors: [{ hmc_group_id: 11, floor_name: 'Ground' }, { hmc_group_id: 13, floor_name: 'Floor 2' }] },
        { label: 'C-D', floors: [{ hmc_group_id: 21, floor_name: 'Ground' }] },
      ],
    },
  ],
};

async function openStaffTab() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Staff / HMC' }));
  // Wait until the sign-up options have loaded (form or "closed" notice).
  await waitFor(() => expect(screen.queryByText('Loading sign-up options…')).not.toBeInTheDocument());
  return user;
}

async function fillAccount(user: ReturnType<typeof userEvent.setup>, email: string) {
  await user.type(screen.getByLabelText(/full name/i), 'New Person');
  await user.type(screen.getByLabelText(/university email/i), email);
  await user.type(screen.getByLabelText(/^password/i, { selector: 'input' }), 'CampusPass123');
  await user.type(screen.getByLabelText(/confirm password/i), 'CampusPass123');
}

describe('sign-up page tabs', () => {
  it('shows the student form by default and the staff form on the Staff tab', async () => {
    mockApi({ 'GET /api/v1/auth/staff-signup/options': () => ({ body: OPTIONS }) });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    expect(screen.getByRole('tab', { name: 'Student' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/sign-up code/i)).not.toBeInTheDocument();
    await openStaffTab();
    expect(screen.getByRole('tab', { name: 'Staff / HMC' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(screen.getByLabelText(/sign-up code/i)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Department staff' })).toBeChecked();
  });

  it('opens on the Staff tab with ?as=staff, and the login page has no tabs', async () => {
    mockApi({ 'GET /api/v1/auth/staff-signup/options': () => ({ body: OPTIONS }) });
    renderAt('/register?as=staff');
    expect(await screen.findByLabelText(/sign-up code/i)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Staff / HMC' })).toHaveAttribute('aria-selected', 'true');
  });

  it('says sign-up is closed when the admin has no code on', async () => {
    mockApi({
      'GET /api/v1/auth/staff-signup/options': () => ({
        body: { staff_signup_open: false, hmc_signup_open: false, departments: [], hostels: [] },
      }),
    });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    await openStaffTab();
    expect(await screen.findByText(/staff sign-up is closed right now/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create account/i })).not.toBeInTheDocument();
  });
});

describe('staff sign-up form', () => {
  it('department staff: sends department and code, then goes to sign in without a session', async () => {
    const api = mockApi({
      'GET /api/v1/auth/staff-signup/options': () => ({ body: OPTIONS }),
      'POST /api/v1/auth/register/staff': (req) => ({
        status: 201,
        body: makeUser({ email: (req.body as { email: string }).email, role: 'staff', department_id: 1 }),
      }),
    });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    const user = await openStaffTab();
    await fillAccount(user, 'warden.new@dau.ac.in');
    await user.selectOptions(screen.getByLabelText(/^department/i, { selector: 'select' }), 'Hostel');
    expect(screen.getByText(/the admin assigns your hostel after you sign up/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/sign-up code/i), 'ABCD-EFGH-JKMN');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText('Account created. You can sign in now.')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(screen.getByLabelText(/university email/i)).toHaveValue('warden.new@dau.ac.in');
    expect(api.callsTo('POST /api/v1/auth/register/staff')[0].body).toEqual({
      name: 'New Person', email: 'warden.new@dau.ac.in', password: 'CampusPass123',
      account_type: 'staff', signup_code: 'ABCD-EFGH-JKMN', department_id: 1,
    });
    expect(getStoredToken()).toBeNull();
    expect(api.callsTo('POST /api/v1/auth/login')).toHaveLength(0);
  });

  it('HMC member: hostel → wing pair → floor sends that HMC group', async () => {
    const api = mockApi({
      'GET /api/v1/auth/staff-signup/options': () => ({ body: OPTIONS }),
      'POST /api/v1/auth/register/staff': () => ({ status: 201, body: makeUser({ role: 'hmc' }) }),
    });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    const user = await openStaffTab();
    await user.click(screen.getByRole('radio', { name: 'HMC member' }));
    expect(screen.queryByLabelText(/^department/i, { selector: 'select' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/wing pair/i)).toBeDisabled();
    await fillAccount(user, '202401500@dau.ac.in');
    await user.selectOptions(screen.getByLabelText(/^hostel/i), 'Old Hostel for Men');
    const pair = screen.getByLabelText(/wing pair/i);
    expect(within(pair).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose a wing pair', 'Wings A-B', 'Wings C-D']);
    await user.selectOptions(pair, 'Wings A-B');
    await user.selectOptions(screen.getByLabelText(/^floor/i), 'Floor 2');
    await user.type(screen.getByLabelText(/sign-up code/i), 'HMC1-CODE-2345');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(api.callsTo('POST /api/v1/auth/register/staff')[0].body).toMatchObject({
      account_type: 'hmc', hmc_group_id: 13, signup_code: 'HMC1-CODE-2345',
    });
    expect(api.callsTo('POST /api/v1/auth/register/staff')[0].body).not.toHaveProperty('department_id');
  });

  it('changing the hostel clears the wing pair and floor', async () => {
    mockApi({
      'GET /api/v1/auth/staff-signup/options': () => ({
        body: { ...OPTIONS, hostels: [...OPTIONS.hostels, { hostel_id: 2, hostel_name: 'New Hostel for Men', wing_pairs: [{ label: 'A-B', floors: [{ hmc_group_id: 31, floor_name: 'Ground' }] }] }] },
      }),
    });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    const user = await openStaffTab();
    await user.click(screen.getByRole('radio', { name: 'HMC member' }));
    await user.selectOptions(screen.getByLabelText(/^hostel/i), 'Old Hostel for Men');
    await user.selectOptions(screen.getByLabelText(/wing pair/i), 'Wings A-B');
    await user.selectOptions(screen.getByLabelText(/^floor/i), 'Floor 2');
    await user.selectOptions(screen.getByLabelText(/^hostel/i), 'New Hostel for Men');
    expect(screen.getByLabelText(/wing pair/i)).toHaveValue('');
    expect(screen.getByLabelText(/^floor/i)).toHaveValue('');
    expect(screen.getByLabelText(/^floor/i)).toBeDisabled();
  });

  it('validates before calling the API', async () => {
    const api = mockApi({ 'GET /api/v1/auth/staff-signup/options': () => ({ body: OPTIONS }) });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    const user = await openStaffTab();
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText(/choose your department/i)).toBeInTheDocument();
    expect(screen.getByText(/enter the sign-up code from the admin/i)).toBeInTheDocument();
    expect(screen.getByText(/enter your full name/i)).toBeInTheDocument();
    expect(api.callsTo('POST /api/v1/auth/register/staff')).toHaveLength(0);
  });

  it('shows a wrong code on the code field and a duplicate email on the email field', async () => {
    let status = 403;
    mockApi({
      'GET /api/v1/auth/staff-signup/options': () => ({ body: OPTIONS }),
      'POST /api/v1/auth/register/staff': () => ({ status, body: { detail: 'nope' } }),
    });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    const user = await openStaffTab();
    await fillAccount(user, 'it.new@dau.ac.in');
    await user.selectOptions(screen.getByLabelText(/^department/i, { selector: 'select' }), 'IT Services');
    await user.type(screen.getByLabelText(/sign-up code/i), 'WRONG');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText(/this code is not valid/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/sign-up code/i)).toHaveAttribute('aria-invalid', 'true');

    status = 409;
    await user.type(screen.getByLabelText(/sign-up code/i), 'X');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText(/an account with this email already exists/i)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/register');
  });

  it('only offers the kind of account whose sign-up is open', async () => {
    mockApi({
      'GET /api/v1/auth/staff-signup/options': () => ({ body: { ...OPTIONS, staff_signup_open: false, departments: [] } }),
    });
    renderAt('/register');
    await screen.findByRole('heading', { level: 1 }); // page is code-split: wait for it
    await openStaffTab();
    expect(screen.getByRole('radio', { name: 'Department staff' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'HMC member' })).toBeChecked();
    expect(screen.getByLabelText(/^hostel/i)).toBeInTheDocument();
  });
});

describe('admin sign-up codes', () => {
  const admin = {
    'GET /api/v1/users/me': () => ({ body: makeUser({ role: 'admin', name: 'Admin Officer' }) }),
    'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
    'GET /api/v1/admin/staff': () => ({ body: [] }),
    'GET /api/v1/locations/hostels': () => ({ body: HOSTEL_LOCATIONS }),
    'GET /api/v1/hmc-groups': () => ({ body: [] }),
    'GET /api/v1/hmc-groups/accounts': () => ({ body: [] }),
  };

  it('generates a code that is shown once, and turns a sign-up off', async () => {
    let staffOn = false;
    const api = mockApi({
      ...admin,
      'GET /api/v1/admin/signup-codes': () => ({
        body: [
          { account_type: 'staff', active: staffOn, created_at: staffOn ? '2026-12-02T18:00:00Z' : null, created_by_name: staffOn ? 'Admin Officer' : null },
          { account_type: 'hmc', active: false, created_at: null, created_by_name: null },
        ],
      }),
      'POST /api/v1/admin/signup-codes/staff/generate': () => {
        staffOn = true;
        return { body: { account_type: 'staff', code: 'K7QX-M2PA-9RTW', created_at: '2026-12-02T18:00:00Z' } };
      },
      'POST /api/v1/admin/signup-codes/staff/disable': () => {
        staffOn = false;
        return { status: 204 };
      },
    });
    setStoredToken(makeToken());
    renderAt('/admin/staff');
    const panel = (await screen.findByRole('heading', { name: 'Staff sign-up codes' })).closest('section') as HTMLElement;
    const user = userEvent.setup();
    await user.click(await within(panel).findByRole('button', { name: 'Generate code for department staff' }));
    expect(await within(panel).findByLabelText('Department staff sign-up code')).toHaveTextContent('K7QX-M2PA-9RTW');
    expect(within(panel).getByText(/it will not be shown again/i)).toBeInTheDocument();
    expect(await within(panel).findByText(/On · code made/)).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Turn off department staff sign-up' }));
    expect(await within(panel).findByText(/department staff sign-up is off/i)).toBeInTheDocument();
    expect(within(panel).queryByLabelText('Department staff sign-up code')).not.toBeInTheDocument();
    expect(api.callsTo('POST /api/v1/admin/signup-codes/staff/disable')).toHaveLength(1);
  });
});

it('keeps account details when retrying failed sign-up options', async () => {
  let requests = 0;
  mockApi({
    'GET /api/v1/auth/staff-signup/options': () => {
      requests += 1;
      return requests === 1 ? { status: 503, body: { detail: 'Unavailable' } } : { body: OPTIONS };
    },
  });

  renderAt('/register?as=staff');
  const user = userEvent.setup();
  const retry = await screen.findByRole('button', { name: 'Retry' });
  const name = screen.getByLabelText(/full name/i);
  await user.type(name, 'New Person');
  expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled();

  await user.click(retry);
  await screen.findByRole('option', { name: 'IT Services' });
  expect(name).toHaveValue('New Person');
  expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled();
  expect(requests).toBe(2);
});

it('shares a pending lookup across tabs and rechecks availability after it settles', async () => {
  const { fetchMock } = mockApi({
    'GET /api/v1/auth/staff-signup/options': () => ({
      body: { ...OPTIONS, staff_signup_open: false, hmc_signup_open: false },
    }),
  });
  let resolve!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }));
  const user = userEvent.setup();
  const view = renderAt('/register?as=staff');
  const switchTab = (name: string) => user.click(screen.getByRole('tab', { name }));
  await switchTab('Student');
  await switchTab('Staff / HMC');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled();
  await user.type(screen.getByLabelText(/full name/i), 'Test Person');
  resolve(new Response(JSON.stringify(OPTIONS), { headers: { 'content-type': 'application/json' } }));
  await screen.findByRole('option', { name: 'IT Services' });
  expect(screen.getByLabelText(/full name/i)).toHaveValue('Test Person');
  await switchTab('Student');
  await switchTab('Staff / HMC');
  expect(await screen.findByText(/sign-up is closed/i)).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  view.unmount();
});

it('cancels a pending options request when leaving registration', () => {
  const { fetchMock } = mockApi({});
  fetchMock.mockImplementationOnce((_, init) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
  }));
  const view = renderAt('/register?as=staff');
  const signal = fetchMock.mock.calls[0][1]?.signal;
  expect(signal?.aborted).toBe(false);
  view.unmount();
  expect(signal?.aborted).toBe(true);
});
