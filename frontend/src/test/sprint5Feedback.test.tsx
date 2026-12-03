import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { setStoredToken } from '../api/client';
import { DEPARTMENTS, makeToken, makeUser, mockApi } from './mockApi';
import { FeedbackForm } from '../components/FeedbackForm';

function renderAt(path: string) {
  setStoredToken(makeToken());
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const baseUser = makeUser({ id: 1, role: 'student', name: 'Aarav Patel' });
const otherStudent = makeUser({ id: 2, role: 'student', name: 'Priya Mehta', email: '202401002@dau.ac.in' });

const resolvedComplaint = {
  id: 42,
  title: 'Water cooler leaking',
  description: 'Water cooler on first floor is leaking constantly.',
  department_id: 1,
  department_name: 'Hostel',
  created_by_id: 1,
  status: 'resolved',
  created_at: '2026-11-10T10:00:00Z',
  resolved_at: '2026-11-12T14:30:00Z',
  reopen_count: 0,
};

const unratedResolvedComplaint = {
  ...resolvedComplaint,
  id: 44,
  title: 'Corridor tubelight flickering',
  description: 'Tubelight near room 204 keeps flickering all evening.',
};

const submittedComplaint = {
  ...resolvedComplaint,
  id: 43,
  status: 'submitted',
  resolved_at: null,
};

describe('S5-09: FeedbackForm component tests', () => {
  it('renders 5 keyboard-accessible radio buttons and comment field without native UTF-16 maxLength truncation', () => {
    render(<FeedbackForm complaintId={42} />);

    expect(screen.getByRole('heading', { name: /how was your complaint resolved/i })).toBeInTheDocument();

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);
    expect(radios[0]).toHaveAttribute('value', '1');
    expect(radios[4]).toHaveAttribute('value', '5');

    const commentInput = screen.getByLabelText(/comments/i, { selector: 'textarea' });
    expect(commentInput).toBeInTheDocument();
    expect(commentInput).not.toHaveAttribute('maxLength');
    expect(screen.getByText('0/500')).toBeInTheDocument();
  });

  it('validates that a rating must be selected before submit', async () => {
    const user = userEvent.setup();
    render(<FeedbackForm complaintId={42} />);

    const submitBtn = screen.getByRole('button', { name: /submit feedback/i });
    await user.click(submitBtn);

    expect(screen.getByText('Please select a rating between 1 and 5.')).toBeInTheDocument();
  });

  it('counts Unicode characters accurately and sends all 350 emoji without UTF-16 truncation', async () => {
    const emoji350 = '😀'.repeat(350);
    expect(emoji350.length).toBe(700); // 700 UTF-16 code units, 350 Unicode code points

    const api = mockApi({
      'POST /api/v1/complaints/42/feedback': (req) => {
        const body = req.body as { rating: number; comment?: string };
        return {
          status: 201,
          body: {
            id: 105,
            complaint_id: 42,
            student_id: 1,
            rating: body.rating,
            comment: body.comment ?? null,
            created_at: '2026-12-01T10:00:00Z',
          },
        };
      },
    });

    const user = userEvent.setup();
    render(<FeedbackForm complaintId={42} />);

    await user.click(screen.getByRole('radio', { name: /5 star/i }));
    const commentInput = screen.getByLabelText(/comments/i, { selector: 'textarea' }) as HTMLTextAreaElement;
    fireEvent.change(commentInput, { target: { value: emoji350 } });

    expect(commentInput.value).toBe(emoji350);
    expect(screen.getByText('350/500')).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /submit feedback/i });
    expect(submitBtn).toBeEnabled();
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('You rated this 5/5')).toBeInTheDocument();
    });
    expect(api.callsTo('POST /api/v1/complaints/42/feedback')[0].body).toEqual({
      rating: 5,
      comment: emoji350,
    });
  });

  it('shows inline error and disables submission when Unicode character count exceeds 500', () => {
    const emoji501 = '😀'.repeat(501);
    render(<FeedbackForm complaintId={42} />);

    const commentInput = screen.getByLabelText(/comments/i, { selector: 'textarea' });
    fireEvent.change(commentInput, { target: { value: emoji501 } });

    expect(screen.getByText('501/500')).toBeInTheDocument();
    expect(screen.getByText(/Comment must be 500 characters or fewer/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit feedback/i })).toBeDisabled();
  });

  it('submits feedback and displays "You rated this 4/5"', async () => {
    const api = mockApi({
      'POST /api/v1/complaints/42/feedback': (req) => {
        const body = req.body as { rating: number; comment?: string };
        return {
          status: 201,
          body: {
            id: 101,
            complaint_id: 42,
            student_id: 1,
            rating: body.rating,
            comment: body.comment ?? null,
            created_at: '2026-11-21T12:00:00Z',
          },
        };
      },
    });

    const user = userEvent.setup();
    render(<FeedbackForm complaintId={42} />);

    const radio4 = screen.getByRole('radio', { name: /4 star/i });
    await user.click(radio4);

    const commentInput = screen.getByLabelText(/comments/i, { selector: 'textarea' });
    await user.type(commentInput, 'Prompt and polite staff.');

    await user.click(screen.getByRole('button', { name: /submit feedback/i }));

    await waitFor(() => {
      expect(screen.getByText('You rated this 4/5')).toBeInTheDocument();
    });
    expect(screen.getByText('"Prompt and polite staff."')).toBeInTheDocument();
    expect(api.callsTo('POST /api/v1/complaints/42/feedback')).toHaveLength(1);
    expect(api.callsTo('POST /api/v1/complaints/42/feedback')[0].body).toEqual({
      rating: 4,
      comment: 'Prompt and polite staff.',
    });
  });

  it('resets state cleanly when switching from a rated complaint to an unrated complaint', () => {
    const { rerender } = render(
      <FeedbackForm
        complaintId={42}
        initialFeedback={{
          id: 99,
          complaint_id: 42,
          student_id: 1,
          rating: 5,
          comment: 'Perfect repair',
          created_at: '2026-11-20T10:00:00Z',
        }}
      />
    );

    expect(screen.getByText('You rated this 5/5')).toBeInTheDocument();

    rerender(<FeedbackForm complaintId={44} initialFeedback={null} />);

    expect(screen.queryByText('You rated this 5/5')).not.toBeInTheDocument();
    expect(screen.queryByText('"Perfect repair"')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /how was your complaint resolved/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit feedback/i })).toBeInTheDocument();
  });

  it('ignores stale submit response if complaintId changes mid-flight', async () => {
    let resolveSubmit: (value: unknown) => void = () => {};
    const api = mockApi({
      'POST /api/v1/complaints/42/feedback': () => ({
        status: 201,
        body: {
          id: 102,
          complaint_id: 42,
          student_id: 1,
          rating: 5,
          comment: 'Old complaint rating',
          created_at: '2026-12-01T10:00:00Z',
        },
      }),
    });

    const originalFetch = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation((input, init) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      if ((init?.method ?? 'GET').toUpperCase() === 'POST' && url.pathname === '/api/v1/complaints/42/feedback') {
        return new Promise((res) => {
          resolveSubmit = () => res(originalFetch(input, init));
        });
      }
      return originalFetch(input, init);
    });

    const user = userEvent.setup();
    const { rerender } = render(<FeedbackForm complaintId={42} />);

    await user.click(screen.getByRole('radio', { name: /5 star/i }));
    await user.click(screen.getByRole('button', { name: /submit feedback/i }));

    rerender(<FeedbackForm complaintId={44} initialFeedback={null} />);
    resolveSubmit(null);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /how was your complaint resolved/i })).toBeInTheDocument();
    });
    expect(screen.queryByText('You rated this 5/5')).not.toBeInTheDocument();
  });

  it('handles 409 Conflict followed by a failed lookup with an error + Retry button, then recovers', async () => {
    let getAttempt = 0;
    mockApi({
      'POST /api/v1/complaints/42/feedback': () => ({
        status: 409,
        body: { detail: 'Feedback already submitted for this complaint' },
      }),
      'GET /api/v1/complaints/42/feedback': () => {
        getAttempt += 1;
        if (getAttempt === 1) {
          return {
            status: 500,
            body: { detail: 'Temporary lookup outage' },
          };
        }
        return {
          status: 200,
          body: {
            id: 88,
            complaint_id: 42,
            student_id: 1,
            rating: 4,
            comment: 'Submitted from mobile app',
            created_at: '2026-11-21T11:00:00Z',
          },
        };
      },
    });

    const user = userEvent.setup();
    render(<FeedbackForm complaintId={42} />);

    await user.click(screen.getByRole('radio', { name: /3 star/i }));
    await user.click(screen.getByRole('button', { name: /submit feedback/i }));

    expect(await screen.findByText(/Temporary lookup outage/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /retry/i });
    await user.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('You rated this 4/5')).toBeInTheDocument();
    });
    expect(getAttempt).toBe(2);
  });

  it('displays error alert when submit fails with server error', async () => {
    mockApi({
      'POST /api/v1/complaints/42/feedback': () => ({
        status: 500,
        body: { detail: 'Internal database error' },
      }),
    });

    const user = userEvent.setup();
    render(<FeedbackForm complaintId={42} />);

    const radio5 = screen.getByRole('radio', { name: /5 star/i });
    await user.click(radio5);

    await user.click(screen.getByRole('button', { name: /submit feedback/i }));

    await waitFor(() => {
      expect(screen.getByText(/Internal database error/)).toBeInTheDocument();
    });
    expect(radio5).toBeChecked();
  });
});

describe('S5-09: ComplaintDetailPage feedback integration tests', () => {
  it('does NOT show feedback form when complaint is not resolved', async () => {
    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: baseUser }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/43': () => ({ body: submittedComplaint }),
      'GET /api/v1/complaints/43/history': () => ({ body: [] }),
    });

    renderAt('/complaints/43');

    await screen.findByRole('heading', { name: 'Water cooler leaking' });
    expect(screen.queryByRole('heading', { name: /resolution feedback/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();
    expect(api.callsTo('GET /api/v1/complaints/43/feedback')).toHaveLength(0);
  });

  it('does NOT render feedback section or fetch feedback for a non-owner student', async () => {
    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: otherStudent }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/42': () => ({ body: resolvedComplaint }),
      'GET /api/v1/complaints/42/history': () => ({ body: [] }),
    });

    renderAt('/complaints/42');

    await screen.findByRole('heading', { name: 'Water cooler leaking' });
    expect(screen.queryByRole('heading', { name: /resolution feedback/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();
    expect(api.callsTo('GET /api/v1/complaints/42/feedback')).toHaveLength(0);
  });

  it('waits for feedback lookup to finish before showing the form, and shows Retry on failed lookup', async () => {
    let feedbackAttempt = 0;
    let resolveFirstLookup: (() => void) | null = null;

    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: baseUser }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/42': () => ({ body: resolvedComplaint }),
      'GET /api/v1/complaints/42/history': () => ({ body: [] }),
      // S5-06: the page now also mounts the comments thread. Answer it with an
      // empty thread so its own "Retry" button does not clash with the feedback Retry.
      'GET /api/v1/complaints/42/comments': () => ({ body: [] }),
      'GET /api/v1/complaints/42/feedback': () => {
        feedbackAttempt += 1;
        if (feedbackAttempt === 1) {
          return { status: 500, body: { detail: 'Feedback service offline' } };
        }
        return { body: null };
      },
    });

    const originalFetch = api.fetchMock.getMockImplementation()!;
    api.fetchMock.mockImplementation((input, init) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === '/api/v1/complaints/42/feedback' && feedbackAttempt === 0) {
        return new Promise((res) => {
          resolveFirstLookup = () => res(originalFetch(input, init));
        });
      }
      return originalFetch(input, init);
    });

    const user = userEvent.setup();
    renderAt('/complaints/42');

    expect(await screen.findByRole('region', { name: 'Loading resolution feedback' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();

    resolveFirstLookup!();

    expect(await screen.findByText(/Feedback service offline/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByRole('heading', { name: /how was your complaint resolved/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit feedback/i })).toBeInTheDocument();
  });

  it('shows "You rated this 4/5" when resolved complaint already has feedback', async () => {
    mockApi({
      'GET /api/v1/users/me': () => ({ body: baseUser }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/42': () => ({ body: resolvedComplaint }),
      'GET /api/v1/complaints/42/history': () => ({ body: [] }),
      'GET /api/v1/complaints/42/feedback': () => ({
        body: {
          id: 55,
          complaint_id: 42,
          student_id: 1,
          rating: 4,
          comment: 'Resolved quickly and cleanly.',
          created_at: '2026-11-15T09:00:00Z',
        },
      }),
    });

    renderAt('/complaints/42');

    expect(await screen.findByText('You rated this 4/5')).toBeInTheDocument();
    expect(screen.getByText('"Resolved quickly and cleanly."')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();
  });

  it('clears old rating and shows new form when switching from a rated complaint to an unrated complaint', async () => {
    mockApi({
      'GET /api/v1/users/me': () => ({ body: baseUser }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/42': () => ({ body: resolvedComplaint }),
      'GET /api/v1/complaints/42/history': () => ({ body: [] }),
      'GET /api/v1/complaints/42/feedback': () => ({
        body: {
          id: 55,
          complaint_id: 42,
          student_id: 1,
          rating: 5,
          comment: 'First complaint rating',
          created_at: '2026-11-15T09:00:00Z',
        },
      }),
      'GET /api/v1/complaints/44': () => ({ body: unratedResolvedComplaint }),
      'GET /api/v1/complaints/44/history': () => ({ body: [] }),
      'GET /api/v1/complaints/44/feedback': () => ({ body: null }),
    });

    renderAt('/complaints/42');

    expect(await screen.findByText('You rated this 5/5')).toBeInTheDocument();

    window.history.pushState(null, '', '/complaints/44');
    fireEvent(window, new PopStateEvent('popstate'));

    expect(await screen.findByRole('heading', { name: 'Corridor tubelight flickering' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /how was your complaint resolved/i })).toBeInTheDocument();
    expect(screen.queryByText('You rated this 5/5')).not.toBeInTheDocument();
    expect(screen.queryByText('"First complaint rating"')).not.toBeInTheDocument();
  });

  it('preserves submitted feedback across reopen and re-resolve without allowing a second rating', async () => {
    let status: 'resolved' | 'reopened' = 'resolved';
    let reopenCount = 0;
    let storedFeedback: {
      id: number;
      complaint_id: number;
      student_id: number;
      rating: number;
      comment: string | null;
      created_at: string;
    } | null = null;
    const recentResolvedAt = new Date(Date.now() - 60_000).toISOString();

    mockApi({
      'GET /api/v1/users/me': () => ({ body: baseUser }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/42': () => ({
        body: {
          ...resolvedComplaint,
          status,
          reopen_count: reopenCount,
          resolved_at: status === 'resolved' ? recentResolvedAt : null,
        },
      }),
      'GET /api/v1/complaints/42/history': () => ({ body: [] }),
      'GET /api/v1/complaints/42/feedback': () => ({ body: storedFeedback }),
      'POST /api/v1/complaints/42/feedback': (req) => {
        if (storedFeedback) {
          return { status: 409, body: { detail: 'Feedback already submitted' } };
        }
        const body = req.body as { rating: number; comment?: string };
        storedFeedback = {
          id: 77,
          complaint_id: 42,
          student_id: 1,
          rating: body.rating,
          comment: body.comment ?? null,
          created_at: new Date().toISOString(),
        };
        return { status: 201, body: storedFeedback };
      },
      'POST /api/v1/complaints/42/reopen': () => {
        status = 'reopened';
        reopenCount += 1;
        return { body: { id: 42, status: 'reopened', reopen_count: reopenCount } };
      },
    });

    const user = userEvent.setup();
    renderAt('/complaints/42');

    // 1. Submit initial rating on resolved complaint
    await user.click(await screen.findByRole('radio', { name: /4 star/i }));
    await user.click(screen.getByRole('button', { name: /submit feedback/i }));
    expect(await screen.findByText('You rated this 4/5')).toBeInTheDocument();

    // 2. Reopen complaint -> feedback panel hides while status is reopened
    await user.click(screen.getByRole('button', { name: /reopen complaint/i }));
    await user.click(screen.getByRole('button', { name: /confirm reopen/i }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /resolution feedback/i })).not.toBeInTheDocument();
    });

    // 3. Complaint is re-resolved and reloaded -> first rating persists and no second form appears
    status = 'resolved';
    renderAt('/complaints/42');
    expect(await screen.findByText('You rated this 4/5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();
  });
});
