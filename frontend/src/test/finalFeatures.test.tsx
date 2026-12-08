/**
 * Final integration features: profile editing for every role, staff and admin
 * complaint search, the admin hostel-assignment fix (CCMS-03), and the cross-tab
 * rules for profile edits and search results.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { setStoredToken, TOKEN_KEY } from '../api/client';
import { DEPARTMENTS, HOSTEL_LOCATIONS, makeStaffScope, makeUser, mockApi, MockRequest } from './mockApi';
import type { UserSafeResponse } from '../types';

const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const tokenFor = (sub: number, n = 0) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: String(sub), exp, iat: exp - 3600 - n })}.sig${n}`;
};
const bearerSub = (req: MockRequest) => {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  return JSON.parse(atob(auth.replace('Bearer ', '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub as string;
};
const last = <T,>(items: T[]): T => items[items.length - 1];
const shellName = () => document.querySelector('.shell-user__name')?.textContent;

function otherTabWrites(token: string) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: token }));
}

function renderAt(path: string, token: string) {
  setStoredToken(token);
  window.history.replaceState(null, '', path);
  return render(<App />);
}

type Handler = (req: MockRequest) => { status?: number; body?: unknown; headers?: Record<string, string> };

afterEach(() => vi.useRealTimers());

// ------------------------------------------------------------------ profile editing

const STUDENT = makeUser({ id: 11, name: 'Aarav Mehta', email: 'aarav@dau.ac.in' });
const STUDENT_B = makeUser({ id: 12, name: 'Diya Patel', email: 'diya@dau.ac.in' });
const STAFF = makeUser({ id: 21, name: 'Rohan Shah', email: 'rohan@dau.ac.in', role: 'staff', department_id: 2 });
const ADMIN = makeUser({ id: 31, name: 'Kiran Rao', email: 'kiran@dau.ac.in', role: 'admin' });
const USERS: Record<string, UserSafeResponse> = { '11': STUDENT, '12': STUDENT_B, '21': STAFF, '31': ADMIN };

function profileApi(extra: Record<string, Handler> = {}) {
  const names: Record<string, string> = {};
  const me = (req: MockRequest) => {
    const u = USERS[bearerSub(req) ?? ''];
    return u ? { body: { ...u, name: names[u.id] ?? u.name } } : { status: 401, body: { detail: 'Not signed in' } };
  };
  const api = mockApi({
    'GET /api/v1/users/me': me,
    'PATCH /api/v1/users/me': (req) => {
      const u = USERS[bearerSub(req) ?? ''];
      if (!u) return { status: 401, body: { detail: 'Not signed in' } };
      names[u.id] = (req.body as { name: string }).name;
      return me(req);
    },
    'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
    'GET /api/v1/users/me/residence': () => ({ status: 404, body: { detail: 'No residence' } }),
    'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(2) }),
    ...extra,
  });
  return api;
}

describe('profile editing', () => {
  it.each([
    ['student', STUDENT],
    ['staff', STAFF],
    ['admin', ADMIN],
  ])('a %s can change their name; it is saved and shown everywhere at once', async (_role, who) => {
    const api = profileApi();
    renderAt('/profile', tokenFor(who.id));
    const user = userEvent.setup();
    await waitFor(() => expect(shellName()).toBe(who.name));

    await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
    const field = screen.getByLabelText(/full name/i);
    expect(field).toHaveValue(who.name);
    await user.clear(field);
    await user.type(field, '  New   Name  ');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Your name was updated.')).toBeInTheDocument();
    const patch = last(api.callsTo('PATCH /api/v1/users/me'));
    expect(patch.body).toEqual({ name: 'New Name' }); // only the name, never role/email/department
    expect(bearerSub(patch)).toBe(String(who.id));
    await waitFor(() => expect(shellName()).toBe('New Name')); // sidebar updates without a reload
    expect(screen.queryByLabelText(/full name/i)).not.toBeInTheDocument();
  });

  it('validates the name before sending and keeps the old one on cancel', async () => {
    const api = profileApi();
    renderAt('/profile', tokenFor(11));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
    const field = screen.getByLabelText(/full name/i);
    await user.clear(field);
    await user.type(field, 'A');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter at least 2 characters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.callsTo('PATCH /api/v1/users/me')).toHaveLength(0);
    expect(screen.getByText('Aarav Mehta', { selector: 'dd' })).toBeInTheDocument();
  });

  it('shows the server error and keeps the form open', async () => {
    profileApi({
      'PATCH /api/v1/users/me': () => ({
        status: 422,
        body: { detail: [{ loc: ['body', 'name'], msg: 'Name must not contain control characters', type: 'value_error' }] },
      }),
    });
    renderAt('/profile', tokenFor(11));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
    await user.clear(screen.getByLabelText(/full name/i));
    await user.type(screen.getByLabelText(/full name/i), 'Valid Name');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(screen.getByLabelText(/full name/i)).toHaveValue('Valid Name');
    expect(shellName()).toBe('Aarav Mehta');
  });

  it('cross-tab: a save that finishes after another tab switched accounts is never applied to the new account', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const api = profileApi();
    const original = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation(async (input, init) => {
      if (String(input).endsWith('/users/me') && init?.method === 'PATCH') await gate;
      return original(input, init);
    });
    renderAt('/profile', tokenFor(11));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
    await user.clear(screen.getByLabelText(/full name/i));
    await user.type(screen.getByLabelText(/full name/i), 'Renamed By A');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    act(() => otherTabWrites(tokenFor(12, 1))); // another tab signs in as student B
    await waitFor(() => expect(shellName()).toBe('Diya Patel'));
    expect(screen.queryByLabelText(/full name/i)).not.toBeInTheDocument(); // A's draft is gone with A's page

    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 30));
    });
    const patch = last(api.callsTo('PATCH /api/v1/users/me'));
    expect(bearerSub(patch)).toBe('11'); // sent for A, who made the change
    expect(shellName()).toBe('Diya Patel'); // B never shows A's new name
    expect(screen.queryByText('Renamed By A')).not.toBeInTheDocument();
    expect(screen.queryByText('Your name was updated.')).not.toBeInTheDocument();
  });
});

// ------------------------------------------------------------------ staff search

function queueItem(id: number, title: string, sub = 'x') {
  return {
    id,
    title,
    description_preview: `Details for ${sub}`,
    department_id: 2,
    department_name: 'IT Services',
    status: 'submitted',
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z',
    resolved_at: null,
    floor_id: null,
    hostel: null,
    wing: null,
    floor: null,
  };
}

function staffApi(itemsFor: (req: MockRequest) => ReturnType<typeof queueItem>[]) {
  return mockApi({
    'GET /api/v1/users/me': (req) => ({ body: USERS[bearerSub(req) ?? ''] }),
    'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
    'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(2) }),
    'GET /api/v1/staff/complaints': (req) => {
      const items = itemsFor(req);
      return { body: items, headers: { 'X-Total-Count': String(items.length) } };
    },
  });
}

const queueCalls = (api: ReturnType<typeof mockApi>) =>
  api.callsTo('GET /api/v1/staff/complaints').filter((c) => c.url.searchParams.get('limit') !== '1');

describe('staff complaint search', () => {
  it('searches the server, combines filters and clears them', async () => {
    const api = staffApi((req) =>
      req.url.searchParams.get('q') === 'router' ? [queueItem(7, 'Router down')] : [queueItem(7, 'Router down'), queueItem(8, 'Projector')],
    );
    renderAt('/staff', tokenFor(21));
    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: /CMP-8\b/ })).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Search complaints' }), 'router{Enter}');
    await waitFor(() => expect(last(queueCalls(api)).url.searchParams.get('q')).toBe('router'));
    await waitFor(() => expect(screen.queryByRole('button', { name: /CMP-8\b/ })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /CMP-7\b/ })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by status'), 'submitted');
    await user.selectOptions(screen.getByLabelText('Sort'), 'oldest');
    await waitFor(() => {
      const p = last(queueCalls(api)).url.searchParams;
      expect([p.get('q'), p.get('status'), p.get('sort'), p.get('offset')]).toEqual(['router', 'submitted', 'oldest', '0']);
    });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      const p = last(queueCalls(api)).url.searchParams;
      expect(p.has('q') || p.has('status') || p.has('sort')).toBe(false);
    });
    expect(screen.getByRole('searchbox', { name: 'Search complaints' })).toHaveValue('');
  });

  it('sends the date range and shows an empty result clearly', async () => {
    const api = staffApi((req) => (req.url.searchParams.has('date_from') ? [] : [queueItem(7, 'Router down')]));
    renderAt('/staff', tokenFor(21));
    const user = userEvent.setup();
    await screen.findByRole('button', { name: /CMP-7\b/ });
    await user.type(screen.getByLabelText('From'), '2026-11-01');
    await waitFor(() => expect(last(queueCalls(api)).url.searchParams.get('date_from')).toBe('2026-11-01'));
    expect(await screen.findByText('No matching complaints')).toBeInTheDocument();
  });

  it('cross-tab: search terms and results never carry over to another account', async () => {
    const api = staffApi((req) =>
      bearerSub(req) === '21' ? [queueItem(7, 'Router down (staff A)')] : [queueItem(9, 'Gym treadmill (staff B)')],
    );
    USERS['22'] = makeUser({ id: 22, name: 'Neha Joshi', email: 'neha@dau.ac.in', role: 'staff', department_id: 3 });
    renderAt('/staff', tokenFor(21));
    const user = userEvent.setup();
    await screen.findByRole('button', { name: /CMP-7\b/ });
    await user.type(screen.getByRole('searchbox', { name: 'Search complaints' }), 'router{Enter}');
    await waitFor(() => expect(last(queueCalls(api)).url.searchParams.get('q')).toBe('router'));

    act(() => otherTabWrites(tokenFor(22, 1)));
    await waitFor(() => expect(shellName()).toBe('Neha Joshi'));
    expect(await screen.findByRole('button', { name: /CMP-9\b/ })).toBeInTheDocument();
    expect(screen.queryByText(/staff A/)).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search complaints' })).toHaveValue('');
    const afterSwitch = queueCalls(api).filter((c) => bearerSub(c) === '22');
    expect(afterSwitch.length).toBeGreaterThan(0);
    expect(afterSwitch.every((c) => !c.url.searchParams.has('q'))).toBe(true);
    delete USERS['22'];
  });
});

// ------------------------------------------------------------------ admin complaints + staff page

const adminRow = (id: number, title: string) => ({
  id,
  title,
  description_preview: 'Preview',
  department_id: 2,
  department_name: 'IT Services',
  status: 'in_progress',
  is_public: false,
  student_name: 'Aarav Mehta',
  student_email: 'aarav@dau.ac.in',
  hostel: null,
  wing: null,
  floor: null,
  reopen_count: 0,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-21T10:00:00Z',
  resolved_at: null,
});

describe('admin complaints', () => {
  it('searches all departments, filters, and opens a read-only detail with the student', async () => {
    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: ADMIN }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/locations/hostels': () => ({ body: HOSTEL_LOCATIONS }),
      'GET /api/v1/admin/complaints': () => ({ body: [adminRow(5, 'Wi-Fi drops')], headers: { 'X-Total-Count': '1' } }),
      'GET /api/v1/admin/complaints/5': () => ({
        body: { ...adminRow(5, 'Wi-Fi drops'), description: 'Full text', visibility_scope: 'private', publication_status: 'private' },
      }),
      'GET /api/v1/complaints/5/history': () => ({
        body: [{ id: 1, complaint_id: 5, from_status: null, to_status: 'submitted', remark: null, actor_id: 11, created_at: '2026-11-20T10:00:00Z' }],
      }),
    });
    renderAt('/admin/complaints', tokenFor(31));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /CMP-5\b/ }));
    const detail = await screen.findByRole('complementary', { name: 'Selected complaint' });
    expect(await within(detail).findByText('Full text')).toBeInTheDocument();
    expect(within(detail).getByText('(aarav@dau.ac.in)')).toBeInTheDocument();
    expect(within(detail).queryByLabelText('New status')).not.toBeInTheDocument(); // admins don't change status here

    await user.type(screen.getByRole('searchbox', { name: 'Search complaints' }), 'aarav@dau.ac.in{Enter}');
    await user.selectOptions(screen.getByLabelText('Department'), String(DEPARTMENTS[1].id));
    await user.selectOptions(screen.getByLabelText('Visibility'), 'private');
    await waitFor(() => {
      const p = last(api.callsTo('GET /api/v1/admin/complaints')).url.searchParams;
      expect([p.get('q'), p.get('department_id'), p.get('visibility'), p.get('offset')]).toEqual([
        'aarav@dau.ac.in',
        String(DEPARTMENTS[1].id),
        'private',
        '0',
      ]);
    });
  });

  it('is not reachable for staff', async () => {
    const api = staffApi(() => []);
    renderAt('/admin/complaints', tokenFor(21));
    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument();
    expect(api.callsTo('GET /api/v1/admin/complaints')).toHaveLength(0);
  });
});

describe('admin staff & hostels (CCMS-03)', () => {
  it('offers hostel checkboxes only for Hostel-department staff', async () => {
    mockApi({
      'GET /api/v1/users/me': () => ({ body: ADMIN }),
      'GET /api/v1/locations/hostels': () => ({ body: HOSTEL_LOCATIONS }),
      'GET /api/v1/admin/staff': () => ({
        body: [
          { id: 1, name: 'Warden Hostel', email: 'w@dau.ac.in', department_id: 1, department_name: 'Hostel', hostels: [] },
          { id: 2, name: 'IT Person', email: 'it@dau.ac.in', department_id: 2, department_name: 'IT Services', hostels: [] },
        ],
      }),
    });
    renderAt('/admin/staff', tokenFor(31));
    const warden = await screen.findByRole('article', { name: 'Hostel assignments for Warden Hostel' });
    expect(within(warden).getAllByRole('checkbox').length).toBeGreaterThan(0);
    const it = screen.getByRole('article', { name: 'Hostel assignments for IT Person' });
    expect(within(it).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(it).queryByRole('button', { name: 'Save assignments' })).not.toBeInTheDocument();
    expect(within(it).getByText('Hostel assignment applies to Hostel staff only.')).toBeInTheDocument();
  });
});
