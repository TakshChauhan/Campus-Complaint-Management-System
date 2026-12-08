import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { setStoredToken } from '../api/client';
import { DEPARTMENTS, makeToken, makeUser, mockApi } from './mockApi';
import { AdminMetricsSummary } from '../types';

function renderAt(path: string) {
  setStoredToken(makeToken());
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const mockMetrics: AdminMetricsSummary = {
  total_complaints: 42,
  status_counts: [
    { status: 'submitted', count: 10 },
    { status: 'in_progress', count: 15 },
    { status: 'resolved', count: 14 },
    { status: 'reopened', count: 3 },
  ],
  department_counts: [
    { department_id: 1, department_name: 'Hostel', count: 18 },
    { department_id: 2, department_name: 'IT Services', count: 14 },
    { department_id: 3, department_name: 'Library', count: 10 },
  ],
  resolution_metrics: {
    window_days: 30,
    department_id: null,
    resolved_count: 14,
    average_resolution_hours: 24.5,
    average_resolution_days: 1.02,
    median_resolution_hours: 18.0,
    min_resolution_hours: 2.5,
    max_resolution_hours: 72.0,
  },
};

const mockFeedback = {
  count: 5,
  average_rating: 3,
  distribution: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 },
  by_department: [
    { department_id: 1, department_name: 'Hostel', count: 3, average_rating: 3.33 },
    { department_id: 2, department_name: 'IT Services', count: 2, average_rating: 2.5 },
  ],
};
const baseAdmin = {
  'GET /api/v1/users/me': () => ({ body: makeUser({ role: 'admin', name: 'Admin Officer' }) }),
  'GET /health': () => ({
    body: { status: 'healthy', project: 'CCMS', version: '2.0.0', environment: 'production', database: 'connected' },
  }),
  'GET /health/ready': () => ({ body: { ready: true, database: 'connected' } }),
  'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
  'GET /api/v1/admin/metrics/summary': () => ({ body: mockMetrics }),
  'GET /api/v1/admin/metrics/feedback': () => ({ body: mockFeedback }),
  'GET /api/v1/admin/coverage-gaps': () => ({ body: [] }),
};

describe('Sprint 2 Admin Workflow — Admin Metrics Dashboard', () => {
  it('loads admin metrics summary and displays complaint counts by status', async () => {
    mockApi(baseAdmin);
    renderAt('/admin');

    // Page title and header
    expect(await screen.findByRole('heading', { name: /admin metrics & system overview/i })).toBeInTheDocument();

    // Verify complaint counts by status
    expect(await screen.findByText('42')).toBeInTheDocument();

    const totalCard = screen.getByTestId('stat-total');
    expect(within(totalCard).getByText('42')).toBeInTheDocument();

    const submittedCard = screen.getByTestId('stat-submitted');
    expect(within(submittedCard).getByText('10')).toBeInTheDocument();

    const inProgressCard = screen.getByTestId('stat-in-progress');
    expect(within(inProgressCard).getByText('15')).toBeInTheDocument();

    const resolvedCard = screen.getByTestId('stat-resolved');
    expect(within(resolvedCard).getByText('14')).toBeInTheDocument();

    const reopenedCard = screen.getByTestId('stat-reopened');
    expect(within(reopenedCard).getByText('3')).toBeInTheDocument();
  });

  it('displays feedback rating summary, distribution and department ratings', async () => {
    mockApi(baseAdmin);
    renderAt('/admin');

    const section = await screen.findByRole('region', { name: /feedback rating summary/i });
    expect(await within(section).findByText('3.00 / 5')).toBeInTheDocument();
    expect(within(section).getAllByText('Average rating')).toHaveLength(2);
    expect(within(section).getByText('Based on 5 responses')).toBeInTheDocument();

    for (const rating of [5, 4, 3, 2, 1]) {
      expect(within(section).getByText(`${rating} stars`)).toBeInTheDocument();

    }

    expect(within(section).getAllByText('1 responses')).toHaveLength(5);

    const table = within(section).getByRole('table', { name: /department-wise feedback ratings/i });
    expect(within(table).getByText('Hostel')).toBeInTheDocument();
    expect(within(table).getByText('3.33 / 5')).toBeInTheDocument();
    expect(within(table).getByText('IT Services')).toBeInTheDocument();
    expect(within(table).getByText('2.50 / 5')).toBeInTheDocument();
  });

  it('displays an empty state when no feedback has been submitted', async () => {
    mockApi({
      ...baseAdmin,
      'GET /api/v1/admin/metrics/feedback': () => ({
        body: {
          count: 0,
          average_rating: null,
          distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
          by_department: [],
        },
      }),
    });

    renderAt('/admin');

    expect(
      await screen.findByText(/no feedback ratings have been submitted yet/i)
    ).toBeInTheDocument();
  });

  it('displays an error when the feedback metrics API fails', async () => {
    mockApi({
      ...baseAdmin,
      'GET /api/v1/admin/metrics/feedback': () => ({
        status: 500,
        body: { detail: 'Feedback metrics unavailable' },
      }),
    });

    renderAt('/admin');

    expect(
      await screen.findByText(/could not load feedback metrics/i)
    ).toBeInTheDocument();
  });

  it('displays rolling-average resolution time without the formula box', async () => {
    mockApi(baseAdmin);
    renderAt('/admin');

    // Resolution metric average hours and days
    expect(await screen.findByText('24.5 hrs')).toBeInTheDocument();
    expect(screen.getByText('(~1.0 days)')).toBeInTheDocument();

    // Additional resolution duration statistics
    expect(screen.getByText('30 days')).toBeInTheDocument();
    expect(screen.getByText('14 complaints')).toBeInTheDocument();
    expect(screen.getByText('18.0 hrs')).toBeInTheDocument();
    expect(screen.getByText('2.5 hrs')).toBeInTheDocument();
    expect(screen.getByText('72.0 hrs')).toBeInTheDocument();

    // The "Average = mean of (resolved_at − created_at)" box was removed in the final UI review.
    expect(screen.queryByRole('region', { name: /metric definition/i })).not.toBeInTheDocument();
  });

  it('displays department-wise complaint breakdown', async () => {
    mockApi(baseAdmin);
    renderAt('/admin');

    const deptTable = await screen.findByRole('table', { name: /department-wise complaint counts/i });
    expect(deptTable).toBeInTheDocument();

    // Verify each department count
    const rows = within(deptTable).getAllByRole('row');
    expect(within(rows[1]).getByText('Hostel')).toBeInTheDocument();
    expect(within(rows[1]).getByText('18')).toBeInTheDocument();

    expect(within(rows[2]).getByText('IT Services')).toBeInTheDocument();
    expect(within(rows[2]).getByText('14')).toBeInTheDocument();

    expect(within(rows[3]).getByText('Library')).toBeInTheDocument();
    expect(within(rows[3]).getByText('10')).toBeInTheDocument();
  });

  it('handles empty resolution metrics gracefully when no complaints are resolved', async () => {
    const emptyMetrics: AdminMetricsSummary = {
      total_complaints: 5,
      status_counts: [
        { status: 'submitted', count: 5 },
        { status: 'in_progress', count: 0 },
        { status: 'resolved', count: 0 },
        { status: 'reopened', count: 0 },
      ],
      department_counts: [
        { department_id: 1, department_name: 'Hostel', count: 5 },
      ],
      resolution_metrics: {
        window_days: 30,
        department_id: null,
        resolved_count: 0,
        average_resolution_hours: null,
        average_resolution_days: null,
        median_resolution_hours: null,
        min_resolution_hours: null,
        max_resolution_hours: null,
      },
    };

    mockApi({
      ...baseAdmin,
      'GET /api/v1/admin/metrics/summary': () => ({ body: emptyMetrics }),
    });

    renderAt('/admin');

    expect(await screen.findByRole('heading', { name: /admin metrics & system overview/i })).toBeInTheDocument();

    // Average time should be dash when 0 complaints resolved, and count is 0 complaints
    expect(await screen.findByText('0 complaints')).toBeInTheDocument();
  });

  it('handles API error state and allows retry with Check again button', async () => {
    let callCount = 0;
    mockApi({
      ...baseAdmin,
      'GET /api/v1/admin/metrics/summary': () => {
        callCount++;
        if (callCount === 1) {
          return { status: 500, body: { detail: 'Metrics database connection failed' } };
        }
        return { body: mockMetrics };
      },
    });

    renderAt('/admin');
    const user = userEvent.setup();

    // Error alert should be displayed
    expect(await screen.findByText(/could not load complaint metrics/i)).toBeInTheDocument();

    // Click "Check again" button
    const retryBtn = screen.getByRole('button', { name: /check again/i });
    await user.click(retryBtn);

    // After retry, metrics should load
    expect(await screen.findByText('24.5 hrs')).toBeInTheDocument();
    expect(screen.queryByText(/could not load complaint metrics/i)).not.toBeInTheDocument();
  });

  it('preserves existing system overview service health indicators and admin profile', async () => {
    mockApi(baseAdmin);
    renderAt('/admin');

    // System health indicators from Sprint 1
    expect(await screen.findByText('Healthy')).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.queryByText('2.0.0')).not.toBeInTheDocument();
    const details = screen.getByRole('button', { name: /^Technical details$/ });
    expect(details).toHaveAttribute('aria-expanded', 'false');
    await userEvent.setup().click(details);
    expect(details).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('2.0.0')).toBeInTheDocument();
    expect(screen.getByText('production')).toBeInTheDocument();
    await userEvent.setup().click(details);
    expect(details).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('2.0.0')).not.toBeInTheDocument();

    // Administrator identity
    expect(screen.getAllByText('Admin Officer').length).toBeGreaterThan(0);
  });

  it('displays dash (—) for department complaint counts when metrics API fails, but keeps 0 when count is zero (Fixes #73)', async () => {
    // 1. When metrics API fails with 500 error
    mockApi({
      ...baseAdmin,
      'GET /api/v1/admin/metrics/summary': () => ({
        status: 500,
        body: { detail: 'Metrics database connection failed' },
      }),
    });

    renderAt('/admin');

    // Table should render departments, but complaint counts must display dash 'â€”', not 0
    const deptTable = await screen.findByRole('table', { name: /department-wise complaint counts/i });
    const errorRows = within(deptTable).getAllByRole('row');

    expect(within(errorRows[1]).getByText('Hostel')).toBeInTheDocument();
    expect(within(errorRows[1]).getByText('—')).toBeInTheDocument();
    expect(within(errorRows[1]).queryByText('0')).not.toBeInTheDocument();

    expect(within(errorRows[2]).getByText('IT Services')).toBeInTheDocument();
    expect(within(errorRows[2]).getByText('—')).toBeInTheDocument();
    expect(within(errorRows[2]).queryByText('0')).not.toBeInTheDocument();
  });
});

it('retries failed complaint metrics from the inline alert and shows deployed commit', async () => {
  let calls = 0;
  mockApi({
    ...baseAdmin,
    'GET /health': () => ({ body: { status: 'healthy', project: 'CCMS', version: '1.0.0', environment: 'staging', database: 'operational', commit: 'a'.repeat(40) } }),
    'GET /api/v1/admin/metrics/summary': () => ++calls === 1
      ? { status: 503, body: { detail: 'Unavailable' } }
      : { body: mockMetrics },
  });
  renderAt('/admin');
  const retry = await screen.findByRole('button', { name: /^Retry metrics$/ });
  await userEvent.setup().click(retry);
  expect(await within(screen.getByTestId('stat-total')).findByText('42')).toBeInTheDocument();
  expect(screen.queryByText('a'.repeat(40))).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: /^Technical details$/ }));
  expect(await screen.findByText('a'.repeat(40))).toBeInTheDocument();
  expect(calls).toBe(2);
});

it('keeps degraded service status visible without expanding technical details', async () => {
  mockApi({
    ...baseAdmin,
    'GET /health': () => ({ body: { status: 'degraded', project: 'CCMS', version: '1.0.0', environment: 'staging', database: 'unavailable' } }),
    'GET /health/ready': () => ({ status: 503, body: { ready: false, database: 'unavailable' } }),
  });
  renderAt('/admin');
  expect(await screen.findByText('Degraded')).toBeInTheDocument();
  expect(await screen.findByText('Not reachable')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Technical details$/ })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('1.0.0')).not.toBeInTheDocument();
});
