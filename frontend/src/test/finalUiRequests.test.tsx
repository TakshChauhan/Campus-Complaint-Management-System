/**
 * Final UI review requests (3 Dec 2026): student delete within 1 hour, status
 * breakdown on the dashboard, admin daily heatmap, no password copy/paste,
 * distinct status colours and title-only page headers.
 */
import { describe, expect, it, vi } from 'vitest';
import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { setStoredToken } from '../api/client';
import { DEPARTMENTS, HOSTEL_LOCATIONS, makeToken, makeUser, mockApi } from './mockApi';
import { residencePromptKey } from '../components/ResidencePrompt';
import { PageHeader, PasswordField, StatusBadge } from '../components/ui';
import { __test as heatmapInternals } from '../components/ComplaintHeatmap';

function renderAt(path: string) {
  setStoredToken(makeToken());
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const student = { 'GET /api/v1/users/me': () => ({ body: makeUser() }) };

function detail(overrides: Record<string, unknown> = {}) {
  return {
    id: 77,
    title: 'Projector broken in LT-3',
    description: 'The projector in LT-3 does not turn on at all.',
    department_id: 2,
    department_name: 'IT Services',
    created_by_id: 1,
    status: 'submitted',
    is_public: false,
    created_at: new Date(Date.now() - 10 * 60_000).toISOString(),
    reopen_count: 0,
    delete_deadline: new Date(Date.now() + 50 * 60_000).toISOString(),
    ...overrides,
  };
}

describe('student delete (1-hour window)', () => {
  it('deletes after confirmation and returns to My complaints', async () => {
    const user = userEvent.setup();
    const api = mockApi({
      ...student,
      'GET /api/v1/complaints/77': () => ({ body: detail() }),
      'GET /api/v1/complaints/77/history': () => ({ body: [] }),
      'DELETE /api/v1/complaints/77': () => ({ status: 204 }),
      'GET /api/v1/complaints/mine': () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
    });
    renderAt('/complaints/77');

    const box = await screen.findByRole('region', { name: 'Delete complaint' });
    expect(within(box).getByText(/min left/)).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Delete complaint' }));
    // Nothing is sent until the student confirms.
    expect(api.callsTo('DELETE /api/v1/complaints/77')).toHaveLength(0);
    await user.click(within(box).getByRole('button', { name: 'Yes, delete' }));

    await waitFor(() => expect(window.location.pathname).toBe('/complaints'));
    expect(api.callsTo('DELETE /api/v1/complaints/77')).toHaveLength(1);
  });

  it('shows the backend reason when the window has already closed', async () => {
    const user = userEvent.setup();
    mockApi({
      ...student,
      'GET /api/v1/complaints/77': () => ({ body: detail() }),
      'GET /api/v1/complaints/77/history': () => ({ body: [] }),
      'DELETE /api/v1/complaints/77': () => ({
        status: 409,
        body: { detail: 'Complaints can only be deleted within 60 minutes of submitting them.' },
      }),
    });
    renderAt('/complaints/77');
    const box = await screen.findByRole('region', { name: 'Delete complaint' });
    await user.click(within(box).getByRole('button', { name: 'Delete complaint' }));
    await user.click(within(box).getByRole('button', { name: 'Yes, delete' }));
    expect(await within(box).findByText(/within 60 minutes/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/complaints/77');
  });

  it('offers no delete once staff have acted or the deadline is gone', async () => {
    for (const body of [detail({ status: 'in_progress', delete_deadline: null }), detail({ delete_deadline: null })]) {
      mockApi({
        ...student,
        'GET /api/v1/complaints/77': () => ({ body }),
        'GET /api/v1/complaints/77/history': () => ({ body: [] }),
      });
      const view = renderAt('/complaints/77');
      await screen.findByRole('heading', { name: 'Projector broken in LT-3' });
      expect(screen.queryByRole('region', { name: 'Delete complaint' })).not.toBeInTheDocument();
      view.unmount();
    }
  });
});

describe('student dashboard status breakdown', () => {
  it('shows in progress (incl. reopened), resolved and rejected under the total', async () => {
    mockApi({
      ...student,
      'GET /api/v1/complaints/mine': () => ({ body: [], headers: { 'X-Total-Count': '9' } }),
      'GET /api/v1/complaints/mine/summary': () => ({
        body: { total: 9, submitted: 1, in_progress: 2, reopened: 1, resolved: 4, rejected: 1, closed: 0 },
      }),
    });
    renderAt('/dashboard');
    const list = await screen.findByRole('list', { name: 'Complaints by status' });
    await waitFor(() => expect(list).toHaveTextContent('In progress3'));
    expect(list).toHaveTextContent('Resolved4');
    expect(list).toHaveTextContent('Rejected1');
  });

  it('still shows the total when the breakdown fails', async () => {
    mockApi({
      ...student,
      'GET /api/v1/complaints/mine': () => ({ body: [], headers: { 'X-Total-Count': '5' } }),
      'GET /api/v1/complaints/mine/summary': () => ({ status: 500, body: { detail: 'boom' } }),
    });
    renderAt('/dashboard');
    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Complaints by status' })).toHaveTextContent('Resolved–');
  });
});

describe('admin daily complaint heatmap', () => {
  const daily = (days: number) => {
    const end = new Date('2026-12-03T00:00:00Z');
    return {
      start_date: new Date(end.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10),
      end_date: '2026-12-03',
      total: 6,
      max_count: 4,
      days: Array.from({ length: days }, (_, i) => {
        const date = new Date(end.getTime() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
        return { date, count: date === '2026-12-03' ? 4 : date === '2026-12-01' ? 2 : 0 };
      }),
    };
  };

  it('renders one labelled cell per day and switches range', async () => {
    const user = userEvent.setup();
    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: makeUser({ role: 'admin' }) }),
      'GET /health': () => ({ body: { status: 'healthy', project: 'CCMS', version: '2', environment: 'test', database: 'ok' } }),
      'GET /health/ready': () => ({ body: { ready: true, database: 'connected' } }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/admin/metrics/summary': () => ({ status: 500, body: { detail: 'x' } }),
      'GET /api/v1/admin/coverage-gaps': () => ({ body: [] }),
      'GET /api/v1/admin/metrics/daily': (req) => ({ body: daily(Number(req.url.searchParams.get('days'))) }),
    });
    renderAt('/admin');

    const grid = await screen.findByRole('grid', { name: /complaints submitted per day, last 182 days/i });
    expect(within(grid).getAllByRole('gridcell')).toHaveLength(182);
    const busy = within(grid).getByLabelText(/^4 complaints on .*3 Dec,? 2026/);
    expect(busy).toHaveClass('heatmap__cell--l4');
    expect(within(grid).getByLabelText(/^2 complaints on .*1 Dec,? 2026/)).toHaveClass('heatmap__cell--l2');
    expect(screen.getByTestId('heatmap-summary')).toHaveTextContent('6 complaints submitted on 2 days');

    await user.hover(busy);
    expect(screen.getByText(/^4 complaints on .*3 Dec,? 2026$/, { selector: '.heatmap-readout' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '3 months' }));
    expect(await screen.findByRole('grid', { name: /last 91 days/i })).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.searchParams.get('days') === '91')).toBe(true);
  });

  it('starts each week column on Sunday', () => {
    const weeks = heatmapInternals.buildWeeks({
      start_date: '2026-12-02',
      end_date: '2026-12-03',
      total: 0,
      max_count: 0,
      days: [
        { date: '2026-12-02', count: 0 }, // Wednesday
        { date: '2026-12-03', count: 0 },
      ],
    });
    expect(weeks).toHaveLength(1);
    expect(weeks[0].slice(0, 3)).toEqual([null, null, null]);
    expect(weeks[0][3]?.date).toBe('2026-12-02');
    expect(heatmapInternals.levelFor(0, 5)).toBe(0);
    expect(heatmapInternals.levelFor(1, 100)).toBe(1);
    expect(heatmapInternals.levelFor(5, 5)).toBe(4);
  });
});

describe('UI polish', () => {
  it('password fields block copy, cut and paste', () => {
    render(<PasswordField label="Password" value="Secret123!" onChange={() => {}} />);
    const input = screen.getByLabelText(/^Password/);
    for (const make of [createEvent.paste, createEvent.copy, createEvent.cut]) {
      const event = make(input);
      fireEvent(input, event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it('gives every status its own colour class', () => {
    const statuses = ['submitted', 'in_progress', 'resolved', 'rejected', 'reopened', 'closed'];
    render(
      <div>
        {statuses.map((s) => (
          <StatusBadge key={s} status={s} />
        ))}
      </div>,
    );
    const classes = statuses.map((s) => document.querySelector(`.status--${s}`));
    expect(classes.every(Boolean)).toBe(true);
  });

  it('page header shows the title only and sets the shadow class on scroll', () => {
    const { container } = render(<PageHeader title="My complaints" />);
    const header = container.querySelector('header.page-header')!;
    expect(header.querySelector('p')).toBeNull();
    expect(header).not.toHaveClass('page-header--scrolled');
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    fireEvent.scroll(window);
    expect(header).toHaveClass('page-header--scrolled');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
});


// ---------------------------------------------------------------- second review round

describe('residence popup for students without a residence', () => {
  const dashboard = {
    ...student,
    'GET /api/v1/complaints/mine': () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
    'GET /api/v1/complaints/mine/summary': () => ({
      body: { total: 0, submitted: 0, in_progress: 0, reopened: 0, resolved: 0, rejected: 0, closed: 0 },
    }),
    'GET /api/v1/locations/hostels': () => ({ body: HOSTEL_LOCATIONS }),
  };

  it('asks for the residence and submits it', async () => {
    window.sessionStorage.clear();
    const user = userEvent.setup();
    const api = mockApi({
      ...dashboard,
      'GET /api/v1/users/me/residence': () => ({ status: 404, body: { detail: 'No residence' } }),
      'PATCH /api/v1/users/me/residence': (req) => ({
        body: { floor_id: (req.body as { floor_id: number }).floor_id, hostel: 'Hostel B', wing: 'North Wing', floor: 'First Floor', status: 'pending', remark: null },
      }),
    });
    renderAt('/dashboard');
    const dialog = await screen.findByRole('dialog', { name: /where do you stay on campus/i });
    await user.click(within(dialog).getByRole('button', { name: /submit residence/i }));
    expect(await within(dialog).findByText(/choose your hostel, wing and floor/i)).toBeInTheDocument();
    expect(api.callsTo('PATCH /api/v1/users/me/residence')).toHaveLength(0);

    await user.selectOptions(await within(dialog).findByLabelText(/hostel building/i, { selector: 'select' }), '2');
    await user.selectOptions(within(dialog).getByLabelText(/wing \/ block/i, { selector: 'select' }), '21');
    await user.selectOptions(within(dialog).getByLabelText(/floor/i, { selector: 'select' }), '202');
    await user.click(within(dialog).getByRole('button', { name: /submit residence/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo('PATCH /api/v1/users/me/residence')[0].body).toEqual({ floor_id: 202 });
    expect(screen.getByText('Residence submitted')).toBeInTheDocument();
  });

  it('"Submit later" closes it and it stays closed for this session', async () => {
    window.sessionStorage.clear();
    const user = userEvent.setup();
    mockApi({ ...dashboard, 'GET /api/v1/users/me/residence': () => ({ status: 404, body: { detail: 'none' } }) });
    const view = renderAt('/dashboard');
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /submit later/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(residencePromptKey(1))).toBe('1');
    view.unmount();

    const api = mockApi({ ...dashboard, 'GET /api/v1/users/me/residence': () => ({ status: 404, body: { detail: 'none' } }) });
    renderAt('/dashboard');
    await screen.findByRole('list', { name: 'Complaints by status' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.callsTo('GET /api/v1/users/me/residence')).toHaveLength(0);
    window.sessionStorage.clear();
  });

  it('does not appear when a residence is already declared', async () => {
    window.sessionStorage.clear();
    mockApi({
      ...dashboard,
      'GET /api/v1/users/me/residence': () => ({
        body: { floor_id: 202, hostel: 'Hostel B', wing: 'North Wing', floor: 'First Floor', status: 'verified', remark: null },
      }),
    });
    renderAt('/dashboard');
    await screen.findByRole('list', { name: 'Complaints by status' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('My complaints loading look', () => {
  it('shows shimmer rows (not the old list) while a filter change loads', async () => {
    const user = userEvent.setup();
    let release: (() => void) | null = null;
    const row = (id: number) => ({
      id, title: `Complaint ${id}`, description_preview: 'Preview', department_id: 2, department_name: 'IT Services',
      status: 'submitted', created_at: '2026-12-01T10:00:00Z', publication_status: 'private',
    });
    mockApi({
      ...student,
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/mine': (req) => {
        if (req.url.searchParams.get('sort') === 'oldest') {
          // Simulate a slow response: hold it until the test releases it.
          return { body: [row(2)], headers: { 'X-Total-Count': '1' } };
        }
        return { body: [row(1)], headers: { 'X-Total-Count': '1' } };
      },
    });
    renderAt('/complaints');
    expect(await screen.findByText('Complaint 1')).toBeInTheDocument();
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', (...args: Parameters<typeof fetch>) =>
      new Promise<Response>((resolve) => {
        release = () => resolve(realFetch(...args));
      }));
    await user.selectOptions(screen.getByLabelText(/sort/i, { selector: 'select' }), 'oldest');
    expect(await screen.findByRole('list', { name: 'Loading complaints' })).toBeInTheDocument();
    expect(screen.queryByText('Complaint 1')).not.toBeInTheDocument();
    release!();
    expect(await screen.findByText('Complaint 2')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Loading complaints' })).not.toBeInTheDocument();
  });
});

describe('account wording', () => {
  it('login page offers "Create an account"', async () => {
    mockApi({});
    window.localStorage.clear();
    window.history.replaceState(null, '', '/login');
    render(<App />);
    expect(await screen.findByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/register');
    expect(screen.queryByText(/create a student account/i)).not.toBeInTheDocument();
  });
});
