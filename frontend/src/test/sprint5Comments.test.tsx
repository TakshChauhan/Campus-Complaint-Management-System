/**
 * Sprint 5 S5-06: complaint comments UI (frontend/src/api/comments.ts and
 * components/ComplaintComments.tsx), on the student detail page and the staff
 * detail panel. The backend (S5-05) is stubbed with fetch mocks that follow
 * the plan's contract: oldest first, limit/offset, X-Total-Count.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ComplaintComments } from '../components/ComplaintComments';
import { COMMENT_MAX_LENGTH, type CommentOut } from '../api/comments';
import { setStoredToken } from '../api/client';
import { DEPARTMENTS, makeStaffScope, makeToken, makeUser, mockApi } from './mockApi';

const STUDENT_URL = '/api/v1/complaints/12/comments';
const STAFF_URL = '/api/v1/staff/complaints/12/comments';

function comment(overrides: Partial<CommentOut> & { id: number }): CommentOut {
  return {
    body: `Comment ${overrides.id}`,
    created_at: `2026-11-1${overrides.id}T10:00:00Z`,
    author_role: 'student',
    author_name: 'Aarav Patel',
    is_mine: true,
    ...overrides,
  };
}

const fromStudent = (id: number, body: string) => comment({ id, body });
const fromStaff = (id: number, body: string) =>
  comment({ id, body, author_role: 'staff', author_name: 'Meera Shah', is_mine: false });

/** Text of every rendered comment as "Label: body", in display order. */
function renderedThread(): string[] {
  return within(screen.getByRole('list', { name: /comments/i }))
    .getAllByRole('listitem')
    .map((item) => {
      const label = item.querySelector('.comment__author')?.textContent;
      const body = item.querySelector('.comment__body')?.textContent;
      return `${label}: ${body}`;
    });
}

describe('ComplaintComments: loading', () => {
  it('loads the thread oldest first with You / Staff labels', async () => {
    const api = mockApi({
      [`GET ${STUDENT_URL}`]: () => ({
        body: [
          fromStudent(1, 'The tap is still leaking.'),
          fromStaff(2, 'A plumber is booked for tomorrow.'),
          fromStudent(3, 'Thank you!'),
        ],
        headers: { 'X-Total-Count': '3' },
      }),
    });

    render(<ComplaintComments complaintId={12} audience="student" />);

    expect(screen.getByLabelText(/loading comments/i)).toBeInTheDocument();
    await screen.findByRole('list', { name: /comments/i });

    expect(renderedThread()).toEqual([
      'You: The tap is still leaking.',
      'Staff: A plumber is booked for tomorrow.',
      'You: Thank you!',
    ]);
    // Staff show their name, the viewer's own comments do not repeat it.
    expect(screen.getByText('Meera Shah')).toBeInTheDocument();
    expect(screen.queryByText('Aarav Patel')).not.toBeInTheDocument();

    const [request] = api.callsTo(`GET ${STUDENT_URL}`);
    expect(request.url.searchParams.get('limit')).toBe('100');
    expect(request.url.searchParams.get('offset')).toBe('0');
    expect(screen.queryByText(/no comments yet/i)).not.toBeInTheDocument();
  });

  it('keeps oldest first even if the server order differs', async () => {
    mockApi({
      [`GET ${STUDENT_URL}`]: () => ({
        body: [fromStudent(3, 'third'), fromStudent(1, 'first'), fromStaff(2, 'second')],
        headers: { 'X-Total-Count': '3' },
      }),
    });
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });
    expect(renderedThread()).toEqual(['You: first', 'Staff: second', 'You: third']);
  });

  it('shows an empty state and still offers the composer', async () => {
    mockApi({ [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }) });
    render(<ComplaintComments complaintId={12} audience="student" />);

    expect(await screen.findByText(/no comments yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /comments/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/add a comment/i)).toBeEnabled();
  });

  it('shows an error with Retry when loading fails, then recovers', async () => {
    let fail = true;
    mockApi({
      [`GET ${STUDENT_URL}`]: () =>
        fail
          ? { status: 500, body: { detail: 'boom' } }
          : { body: [fromStaff(1, 'Back online.')], headers: { 'X-Total-Count': '1' } },
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);

    expect(await screen.findByText(/couldn't load comments/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/add a comment/i)).not.toBeInTheDocument();

    fail = false;
    await user.click(screen.getByRole('button', { name: /retry/i }));
    await screen.findByText('Back online.');
  });

  it('loads further pages on demand using offset and X-Total-Count', async () => {
    const api = mockApi({
      [`GET ${STUDENT_URL}`]: (req) =>
        req.url.searchParams.get('offset') === '0'
          ? { body: [fromStudent(1, 'one'), fromStaff(2, 'two')], headers: { 'X-Total-Count': '3' } }
          : { body: [fromStudent(3, 'three')], headers: { 'X-Total-Count': '3' } },
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);

    await screen.findByRole('list', { name: /comments/i });
    expect(renderedThread()).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: /load more comments/i }));
    await waitFor(() => expect(renderedThread()).toHaveLength(3));

    expect(renderedThread()[2]).toBe('You: three');
    expect(api.callsTo(`GET ${STUDENT_URL}`)[1].url.searchParams.get('offset')).toBe('2');
    expect(screen.queryByRole('button', { name: /load more comments/i })).not.toBeInTheDocument();
  });
});

describe('ComplaintComments: posting', () => {
  it('appends the new comment, sends the stripped text and clears the box', async () => {
    const api = mockApi({
      [`GET ${STUDENT_URL}`]: () => ({
        body: [fromStaff(1, 'Please share the room number.')],
        headers: { 'X-Total-Count': '1' },
      }),
      [`POST ${STUDENT_URL}`]: (req) => ({
        status: 201,
        body: comment({ id: 2, body: (req.body as { body: string }).body, created_at: '2026-11-19T12:00:00Z' }),
      }),
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    await user.type(screen.getByLabelText(/add a comment/i), '   Room 204, second floor.  ');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() =>
      expect(renderedThread()).toEqual([
        'Staff: Please share the room number.',
        'You: Room 204, second floor.',
      ]),
    );
    expect(api.callsTo(`POST ${STUDENT_URL}`)[0].body).toEqual({ body: 'Room 204, second floor.' });
    expect(screen.getByLabelText(/add a comment/i)).toHaveValue('');
    expect(screen.getByText(`0/${COMMENT_MAX_LENGTH}`)).toBeInTheDocument();
    // The reply is appended locally, not by re-fetching the whole thread.
    expect(api.callsTo(`GET ${STUDENT_URL}`)).toHaveLength(1);
  });

  it('replaces the empty state with the first comment', async () => {
    mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
      [`POST ${STUDENT_URL}`]: () => ({ status: 201, body: fromStudent(1, 'First!') }),
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByText(/no comments yet/i);

    await user.type(screen.getByLabelText(/add a comment/i), 'First!');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(renderedThread()).toEqual(['You: First!']));
    expect(screen.queryByText(/no comments yet/i)).not.toBeInTheDocument();
  });

  it('disables the textarea and button while sending, then re-enables them', async () => {
    let finish: (res: Response) => void = () => {};
    const gate = new Promise<Response>((resolve) => (finish = resolve));
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'POST') return gate;
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json', 'X-Total-Count': '0' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);

    await user.type(box, 'Please hurry');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(box).toBeDisabled());
    expect(screen.getByRole('button', { name: /sending/i })).toBeDisabled();
    expect(box).toHaveValue('Please hurry'); // text stays visible while sending

    finish(
      new Response(JSON.stringify(fromStudent(1, 'Please hurry')), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await waitFor(() => expect(box).toBeEnabled());
    expect(box).toHaveValue('');
    expect(box).toHaveFocus(); // focus returns so they can keep typing
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  it('keeps the typed text and shows the error when posting fails, then allows a retry', async () => {
    let failing = true;
    const api = mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: [fromStaff(1, 'Hello')], headers: { 'X-Total-Count': '1' } }),
      [`POST ${STUDENT_URL}`]: () =>
        failing
          ? { status: 500, body: { detail: 'Server exploded' } }
          : { status: 201, body: fromStudent(2, 'My careful message') },
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    const box = screen.getByLabelText(/add a comment/i);
    await user.type(box, 'My careful message');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/comment not sent/i);
    expect(box).toHaveValue('My careful message');
    expect(box).toBeEnabled();
    expect(screen.getByRole('button', { name: /post comment/i })).toBeEnabled();
    expect(renderedThread()).toEqual(['Staff: Hello']); // nothing was appended

    failing = false;
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await waitFor(() => expect(renderedThread()).toEqual(['Staff: Hello', 'You: My careful message']));
    expect(box).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.callsTo(`POST ${STUDENT_URL}`)).toHaveLength(2);
  });

  it('shows the server message for a rejected body and keeps the text', async () => {
    mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
      [`POST ${STUDENT_URL}`]: () => ({
        status: 422,
        body: { detail: [{ loc: ['body', 'body'], msg: 'Comment must be 1-1000 characters.', type: 'value_error' }] },
      }),
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);

    await user.type(box, 'x');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    expect(await screen.findByText(/must be 1-1000 characters/i)).toBeInTheDocument();
    expect(box).toHaveValue('x');
  });
});

describe('ComplaintComments: composer limits', () => {
  it('counts characters against the 1000 limit', async () => {
    mockApi({ [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }) });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);

    const box = await screen.findByLabelText(/add a comment/i);
    expect(screen.getByText('0/1000')).toBeInTheDocument();
    // No native maxlength: it counts UTF-16 units, not the characters the server counts.
    expect(box).not.toHaveAttribute('maxlength');

    await user.type(box, 'hello');
    expect(screen.getByText('5/1000')).toBeInTheDocument();
  });

  it('cannot send an empty or whitespace-only comment', async () => {
    const api = mockApi({ [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }) });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);

    const button = await screen.findByRole('button', { name: /post comment/i });
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText(/add a comment/i), '    ');
    expect(button).toBeDisabled();
    expect(api.callsTo(`POST ${STUDENT_URL}`)).toHaveLength(0);
  });

  it('accepts exactly 1000 characters', async () => {
    mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
      [`POST ${STUDENT_URL}`]: (req) => ({
        status: 201,
        body: fromStudent(1, (req.body as { body: string }).body),
      }),
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);

    const box = await screen.findByLabelText(/add a comment/i);
    await user.click(box);
    await user.paste('a'.repeat(1000));
    expect(screen.getByText('1000/1000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /post comment/i })).toBeEnabled();
  });
});

describe('ComplaintComments: 404 handling', () => {
  it('shows an "unavailable" message instead of crashing when the thread is 404', async () => {
    mockApi({ [`GET ${STUDENT_URL}`]: () => ({ status: 404, body: { detail: 'Complaint not found.' } }) });
    render(<ComplaintComments complaintId={12} audience="student" />);

    expect(await screen.findByText(/comments aren't available for this complaint/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/add a comment/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // The heading stays so the page layout does not jump.
    expect(screen.getByRole('heading', { name: 'Comments' })).toBeInTheDocument();
  });

  it('handles a 404 on post (access lost mid-session) without losing the page', async () => {
    mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: [fromStaff(1, 'Hi')], headers: { 'X-Total-Count': '1' } }),
      [`POST ${STUDENT_URL}`]: () => ({ status: 404, body: { detail: 'Complaint not found.' } }),
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    await user.type(screen.getByLabelText(/add a comment/i), 'Anyone there?');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    expect(await screen.findByText(/comments aren't available for this complaint/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/add a comment/i)).not.toBeInTheDocument();
  });
});

describe('ComplaintComments: staff audience', () => {
  it('uses the staff routes and labels the student as "Student"', async () => {
    const api = mockApi({
      [`GET ${STAFF_URL}`]: () => ({
        body: [
          comment({ id: 1, body: 'Still not fixed', author_role: 'student', author_name: 'Aarav Patel', is_mine: false }),
          comment({ id: 2, body: 'On it', author_role: 'staff', author_name: 'Hostel Staff', is_mine: true }),
          comment({ id: 3, body: 'Colleague note', author_role: 'staff', author_name: 'Other Staff', is_mine: false }),
        ],
        headers: { 'X-Total-Count': '3' },
      }),
      [`POST ${STAFF_URL}`]: (req) => ({
        status: 201,
        body: comment({ id: 4, body: (req.body as { body: string }).body, author_role: 'staff', is_mine: true }),
      }),
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="staff" headingLevel={3} />);
    await screen.findByRole('list', { name: /comments/i });

    expect(renderedThread()).toEqual(['Student: Still not fixed', 'You: On it', 'Staff: Colleague note']);
    expect(screen.getByRole('heading', { level: 3, name: 'Comments' })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/add a comment/i), 'Fixed today');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await waitFor(() => expect(renderedThread()).toHaveLength(4));

    expect(api.callsTo(`GET ${STUDENT_URL}`)).toHaveLength(0);
    expect(api.callsTo(`POST ${STAFF_URL}`)).toHaveLength(1);
  });
});

describe('ComplaintComments: switching complaints', () => {
  it('drops the draft and the old thread when the complaint changes', async () => {
    mockApi({
      'GET /api/v1/complaints/12/comments': () => ({ body: [fromStaff(1, 'Thread twelve')], headers: { 'X-Total-Count': '1' } }),
      'GET /api/v1/complaints/13/comments': () => ({ body: [fromStaff(1, 'Thread thirteen')], headers: { 'X-Total-Count': '1' } }),
    });
    const user = userEvent.setup();
    const { rerender } = render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByText('Thread twelve');
    await user.type(screen.getByLabelText(/add a comment/i), 'draft for twelve');

    rerender(<ComplaintComments complaintId={13} audience="student" />);

    await screen.findByText('Thread thirteen');
    expect(screen.queryByText('Thread twelve')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/add a comment/i)).toHaveValue('');
  });
});

// ------------------------------------------------------------------ mounted on the real pages

const complaintBody = {
  id: 12,
  title: 'Leaking tap in room 204',
  description: 'The tap has been leaking for three days.',
  department_id: 1,
  department_name: 'Hostel',
  created_by_id: 1,
  status: 'in_progress',
  is_public: false,
  reopen_count: 0,
  created_at: '2026-11-10T09:00:00Z',
  updated_at: '2026-11-11T09:00:00Z',
  resolved_at: null,
};

describe('ComplaintComments: on the student ComplaintDetailPage', () => {
  it('shows the thread under the status history', async () => {
    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: makeUser() }),
      'GET /api/v1/complaints/12': () => ({ body: complaintBody }),
      'GET /api/v1/complaints/12/history': () => ({ body: [] }),
      [`GET ${STUDENT_URL}`]: () => ({
        body: [fromStaff(1, 'We will fix it today.')],
        headers: { 'X-Total-Count': '1' },
      }),
    });
    setStoredToken(makeToken());
    window.history.replaceState(null, '', '/complaints/12');
    render(<App />);

    expect(await screen.findByText('We will fix it today.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Comments' })).toBeInTheDocument();
    expect(screen.getByLabelText(/add a comment/i)).toBeEnabled();
    expect(api.callsTo(`GET ${STUDENT_URL}`)).toHaveLength(1);
  });

  it('stays open on a rejected complaint so the student can ask why', async () => {
    mockApi({
      'GET /api/v1/users/me': () => ({ body: makeUser() }),
      'GET /api/v1/complaints/12': () => ({ body: { ...complaintBody, status: 'rejected' } }),
      'GET /api/v1/complaints/12/history': () => ({ body: [] }),
      [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
    });
    setStoredToken(makeToken());
    window.history.replaceState(null, '', '/complaints/12');
    render(<App />);

    expect(await screen.findByLabelText(/add a comment/i)).toBeEnabled();
  });

  it('does not break the page when the comments request fails', async () => {
    mockApi({
      'GET /api/v1/users/me': () => ({ body: makeUser() }),
      'GET /api/v1/complaints/12': () => ({ body: complaintBody }),
      'GET /api/v1/complaints/12/history': () => ({ body: [] }),
      [`GET ${STUDENT_URL}`]: () => ({ status: 404, body: { detail: 'Complaint not found.' } }),
    });
    setStoredToken(makeToken());
    window.history.replaceState(null, '', '/complaints/12');
    render(<App />);

    expect(await screen.findByText(/comments aren't available/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Leaking tap in room 204' })).toBeInTheDocument();
  });
});

describe('ComplaintComments: on the staff detail view', () => {
  const staff = makeUser({ id: 5, role: 'staff', name: 'Hostel Staff', department_id: 1 });
  const queueItem = {
    id: 12,
    title: 'Leaking tap in room 204',
    description_preview: 'The tap has been leaking',
    department_id: 1,
    department_name: 'Hostel',
    status: 'in_progress',
    created_at: '2026-11-10T09:00:00Z',
    updated_at: '2026-11-11T09:00:00Z',
    resolved_at: null,
    floor_id: null,
    hostel: null,
    wing: null,
    floor: null,
  };

  it('loads the staff thread when a complaint is opened, and posts to the staff route', async () => {
    const api = mockApi({
      'GET /api/v1/users/me': () => ({ body: staff }),
      'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(1, [1]) }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/staff/complaints': () => ({ body: [queueItem], headers: { 'X-Total-Count': '1' } }),
      'GET /api/v1/staff/complaints/12': () => ({ body: { ...complaintBody, hostel: null, wing: null, floor: null } }),
      'GET /api/v1/complaints/12/history': () => ({ body: [] }),
      [`GET ${STAFF_URL}`]: () => ({
        body: [comment({ id: 1, body: 'Is anyone coming?', is_mine: false })],
        headers: { 'X-Total-Count': '1' },
      }),
      [`POST ${STAFF_URL}`]: (req) => ({
        status: 201,
        body: comment({ id: 2, body: (req.body as { body: string }).body, author_role: 'staff', is_mine: true }),
      }),
    });
    setStoredToken(makeToken());
    window.history.replaceState(null, '', '/staff');
    render(<App />);
    const user = userEvent.setup();

    // Nothing is requested until a complaint is opened.
    await user.click(await screen.findByRole('button', { name: /CMP-12\b/ }));

    expect(await screen.findByText('Is anyone coming?')).toBeInTheDocument();
    expect(screen.getByText('Student')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/add a comment/i), 'Plumber arrives at 4pm.');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(screen.getByText('Plumber arrives at 4pm.')).toBeInTheDocument());
    expect(api.callsTo(`POST ${STAFF_URL}`)[0].body).toEqual({ body: 'Plumber arrives at 4pm.' });
    expect(api.callsTo(`GET ${STUDENT_URL}`)).toHaveLength(0);
  });
});


// ------------------------------------------------------------------ review round: #123 vs #115

/** `n` alternating student / staff comments with ids 1..n and strictly increasing timestamps. */
function makeThread(n: number): CommentOut[] {
  return Array.from({ length: n }, (_, i) => {
    const id = i + 1;
    const created_at = new Date(Date.UTC(2026, 10, 1, 0, id)).toISOString();
    return id % 2 === 1
      ? comment({ id, body: `Comment ${id}`, created_at })
      : comment({ id, body: `Comment ${id}`, created_at, author_role: 'staff', author_name: 'Meera Shah', is_mine: false });
  });
}

const labelled = (c: CommentOut) => `${c.is_mine ? 'You' : c.author_role === 'student' ? 'Student' : 'Staff'}: ${c.body}`;

/**
 * A stateful stand-in for the S5-05 API: oldest first, limit/offset, X-Total-Count,
 * and a POST that appends. `server` can be pushed to directly to simulate a reply
 * from the other party arriving while the viewer is typing.
 */
function threadServer(server: CommentOut[], url = STUDENT_URL) {
  const failTailOnce = { armed: false };
  const api = mockApi({
    [`GET ${url}`]: (req) => {
      const limit = Number(req.url.searchParams.get('limit'));
      const offset = Number(req.url.searchParams.get('offset'));
      if (failTailOnce.armed && offset > 0) {
        failTailOnce.armed = false;
        return { status: 500, body: { detail: 'Temporary failure' } };
      }
      return { body: server.slice(offset, offset + limit), headers: { 'X-Total-Count': String(server.length) } };
    },
    [`POST ${url}`]: (req) => {
      const id = server.length + 1;
      const created = comment({
        id,
        body: (req.body as { body: string }).body,
        created_at: new Date(Date.UTC(2026, 10, 1, 0, id)).toISOString(),
      });
      server.push(created);
      return { status: 201, body: created };
    },
  });
  const offsets = () => api.callsTo(`GET ${url}`).map((c) => Number(c.url.searchParams.get('offset')));
  return { api, offsets, failTailOnce };
}

describe('ComplaintComments: posting on a long thread', () => {
  it('shows the new comment and the replies sent meanwhile, in order, without Load more', async () => {
    const server = makeThread(150);
    const { offsets } = threadServer(server);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });
    expect(renderedThread()).toHaveLength(100);
    expect(screen.getByRole('button', { name: /load more comments/i })).toBeInTheDocument();

    // Staff answer while the student is still typing.
    server.push(
      comment({ id: 151, body: 'Staff replied meanwhile', created_at: new Date(Date.UTC(2026, 10, 1, 0, 151)).toISOString(), author_role: 'staff', author_name: 'Meera Shah', is_mine: false }),
    );
    await user.type(screen.getByLabelText(/add a comment/i), 'My newest message');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(renderedThread()).toHaveLength(152));
    const thread = renderedThread();
    expect(thread).toEqual(server.map(labelled));
    expect(thread[thread.length - 2]).toBe('Staff: Staff replied meanwhile');
    expect(thread[thread.length - 1]).toBe('You: My newest message');
    expect(new Set(thread).size).toBe(152); // no duplicates
    expect(screen.queryByRole('button', { name: /load more comments/i })).not.toBeInTheDocument();
    expect(offsets()).toEqual([0, 100]);
    expect(screen.getByLabelText(/add a comment/i)).toHaveValue('');
  });

  it('loads every page between what is shown and the new comment', async () => {
    const server = makeThread(250);
    const { offsets } = threadServer(server);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    // Staff reply while the student is typing: it sits two pages past what is on screen.
    server.push(
      comment({ id: 251, body: 'Staff replied meanwhile', created_at: new Date(Date.UTC(2026, 10, 1, 0, 251)).toISOString(), author_role: 'staff', author_name: 'Meera Shah', is_mine: false }),
    );
    await user.type(screen.getByLabelText(/add a comment/i), 'After a very long thread');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(renderedThread()).toHaveLength(252));
    const thread = renderedThread();
    expect(thread).toEqual(server.map(labelled));
    expect(thread[250]).toBe('Staff: Staff replied meanwhile'); // not hidden until reload
    expect(thread[251]).toBe('You: After a very long thread');
    expect(new Set(thread).size).toBe(252);
    expect(offsets()).toEqual([0, 100, 200]);
    expect(screen.queryByRole('button', { name: /load more comments/i })).not.toBeInTheDocument();
  });

  it('works when the thread is an exact multiple of the page size', async () => {
    const server = makeThread(200);
    const { offsets } = threadServer(server);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    await user.type(screen.getByLabelText(/add a comment/i), 'Page boundary');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(renderedThread()).toHaveLength(201));
    expect(renderedThread()).toEqual(server.map(labelled));
    expect(offsets()).toEqual([0, 100, 200]);
  });

  it('does not duplicate comments when Load more was used before posting', async () => {
    const server = makeThread(150);
    threadServer(server);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });
    await user.click(screen.getByRole('button', { name: /load more comments/i }));
    await waitFor(() => expect(renderedThread()).toHaveLength(150));

    await user.type(screen.getByLabelText(/add a comment/i), 'Posted after loading everything');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(renderedThread()).toHaveLength(151));
    expect(renderedThread()).toEqual(server.map(labelled));
  });

  it('lets the user keep typing while the rest of the thread loads', async () => {
    const server = makeThread(150);
    threadServer(server);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    await user.type(screen.getByLabelText(/add a comment/i), 'First');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    // The box is usable again as soon as the POST has returned.
    await waitFor(() => expect(screen.getByLabelText(/add a comment/i)).toBeEnabled());
    await waitFor(() => expect(renderedThread()).toHaveLength(151));
  });

  it('keeps the sent comment out of the way, and offers a retry, when the rest of the thread fails to load', async () => {
    const server = makeThread(150);
    const { failTailOnce, offsets } = threadServer(server);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    failTailOnce.armed = true;
    await user.type(screen.getByLabelText(/add a comment/i), 'Sent, then the refresh broke');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    expect(await screen.findByText(/your comment was sent/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/add a comment/i)).toHaveValue(''); // it was sent, so no draft is kept
    expect(renderedThread()).toHaveLength(100); // nothing is shown out of order

    await user.click(screen.getByRole('button', { name: /load more comments/i }));
    await waitFor(() => expect(renderedThread()).toHaveLength(151));
    expect(renderedThread()).toEqual(server.map(labelled));
    expect(screen.queryByText(/your comment was sent/i)).not.toBeInTheDocument();
    expect(offsets()).toEqual([0, 100, 100]);
    expect(screen.getByRole('list', { name: /comments/i })).toBeInTheDocument();
  });

  it('hides the thread if access is lost while the rest of it is loading', async () => {
    const server = makeThread(150);
    threadServer(server);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });

    // After the POST succeeds, every later read is a 404.
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await realFetch(input, init);
      if ((init?.method ?? 'GET').toUpperCase() === 'POST') {
        vi.stubGlobal('fetch', async () =>
          new Response(JSON.stringify({ detail: 'Complaint not found.' }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return res;
    });

    await user.type(screen.getByLabelText(/add a comment/i), 'Sent just before access changed');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    expect(await screen.findByText(/comments aren't available for this complaint/i)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /comments/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Comment 1')).not.toBeInTheDocument();
  });

  it('uses the same behaviour on the staff route', async () => {
    const server = makeThread(130).map((c) => ({ ...c, is_mine: !c.is_mine }));
    const { offsets } = threadServer(server, STAFF_URL);
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="staff" headingLevel={3} />);
    await screen.findByRole('list', { name: /comments/i });

    await user.type(screen.getByLabelText(/add a comment/i), 'Staff note');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(renderedThread()).toHaveLength(131));
    expect(renderedThread().pop()).toBe('You: Staff note');
    expect(offsets()).toEqual([0, 100]);
  });
});

describe('ComplaintComments: the limit counts characters, not UTF-16 units', () => {
  const emoji = (n: number) => '😀'.repeat(n);
  const echoPost = () =>
    mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: [], headers: { 'X-Total-Count': '0' } }),
      [`POST ${STUDENT_URL}`]: (req) => ({ status: 201, body: fromStudent(1, (req.body as { body: string }).body) }),
    });

  it('keeps all 600 pasted emoji and sends them', async () => {
    const api = echoPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);

    await user.click(box);
    await user.paste(emoji(600));

    expect(box).toHaveValue(emoji(600)); // not cut to 500
    expect(screen.getByText('600/1000')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(api.callsTo(`POST ${STUDENT_URL}`)).toHaveLength(1));
    expect(api.callsTo(`POST ${STUDENT_URL}`)[0].body).toEqual({ body: emoji(600) });
    expect(Array.from((api.callsTo(`POST ${STUDENT_URL}`)[0].body as { body: string }).body)).toHaveLength(600);
  });

  it('accepts exactly 1000 emoji', async () => {
    const api = echoPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);
    await user.click(box);
    await user.paste(emoji(1000));

    expect(box).toHaveValue(emoji(1000)); // all of it, not 500
    expect(screen.getByText('1000/1000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /post comment/i })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await waitFor(() => expect(api.callsTo(`POST ${STUDENT_URL}`)).toHaveLength(1));
    expect(api.callsTo(`POST ${STUDENT_URL}`)[0].body).toEqual({ body: emoji(1000) });
  });

  it('counts mixed text by characters: 500 emoji + 500 letters is exactly the limit', async () => {
    echoPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);
    await user.click(box);
    await user.paste(emoji(500) + 'a'.repeat(500));

    expect(box).toHaveValue(emoji(500) + 'a'.repeat(500)); // nothing lost
    expect(screen.getByText('1000/1000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /post comment/i })).toBeEnabled();
  });

  it('rejects 1001 emoji visibly, without truncating or sending', async () => {
    const api = echoPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);
    await user.click(box);
    await user.paste(emoji(1001));

    expect(box).toHaveValue(emoji(1001)); // the text is never silently cut
    expect(screen.getByText('1001/1000')).toBeInTheDocument();
    expect(screen.getByText(/limited to 1000 characters/i)).toBeInTheDocument();
    expect(box).toBeInvalid();
    expect(screen.getByRole('button', { name: /post comment/i })).toBeDisabled();
    expect(api.callsTo(`POST ${STUDENT_URL}`)).toHaveLength(0);

    // Trimming it back to the limit makes it sendable again.
    await user.clear(box);
    await user.paste(emoji(1000));
    expect(screen.getByText('1000/1000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /post comment/i })).toBeEnabled();
  });

  it('measures the trimmed text, as the server does: 1000 characters plus spaces is fine', async () => {
    const api = echoPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);
    await user.click(box);
    await user.paste('  ' + 'a'.repeat(1000) + '   ');

    expect(screen.getByText('1000/1000')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await waitFor(() => expect(api.callsTo(`POST ${STUDENT_URL}`)).toHaveLength(1));
    expect(api.callsTo(`POST ${STUDENT_URL}`)[0].body).toEqual({ body: 'a'.repeat(1000) });
  });

  it('counts plain ASCII the same way', async () => {
    echoPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    const box = await screen.findByLabelText(/add a comment/i);
    await user.click(box);
    await user.paste('a'.repeat(1001));
    expect(screen.getByText('1001/1000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /post comment/i })).toBeDisabled();
  });
});

describe('ComplaintComments: 404 on post keeps the unsent draft', () => {
  const restricted = [fromStaff(1, 'Internal: restricted staff reply'), fromStudent(2, 'Restricted student message')];

  function accessLostOnPost() {
    return mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: restricted, headers: { 'X-Total-Count': '2' } }),
      [`POST ${STUDENT_URL}`]: () => ({ status: 404, body: { detail: 'Complaint not found.' } }),
    });
  }

  it('hides the thread but lets the user copy what they typed', async () => {
    accessLostOnPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByText('Internal: restricted staff reply');

    const draft = 'Line one\n\n  Line two with 😀 and “quotes”  ';
    await user.click(screen.getByLabelText(/add a comment/i));
    await user.paste(draft);
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    expect(await screen.findByText(/comments aren't available for this complaint/i)).toBeInTheDocument();

    // Nothing from the thread is left on screen.
    expect(screen.queryByText(/restricted/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /comments/i })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/restricted/i);

    // The draft is still there, read-only, exactly as typed, and not postable.
    const kept = screen.getByLabelText(/your unsent comment/i);
    expect(kept).toHaveValue(draft);
    expect(kept).toHaveAttribute('readonly');
    expect(screen.queryByLabelText(/add a comment/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /post comment/i })).not.toBeInTheDocument();
  });

  it('copies the draft to the clipboard', async () => {
    accessLostOnPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByText('Internal: restricted staff reply');
    await user.type(screen.getByLabelText(/add a comment/i), 'Please keep this');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await screen.findByLabelText(/your unsent comment/i);

    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(screen.getByRole('button', { name: /copy/i }));

    expect(writeText).toHaveBeenCalledWith('Please keep this');
    expect(await screen.findByText(/copied/i)).toBeInTheDocument();
  });

  it('tells the user to copy by hand if the clipboard is blocked', async () => {
    accessLostOnPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByText('Internal: restricted staff reply');
    await user.type(screen.getByLabelText(/add a comment/i), 'Please keep this');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await screen.findByLabelText(/your unsent comment/i);

    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    (document as unknown as { execCommand: () => boolean }).execCommand = () => false;
    await user.click(screen.getByRole('button', { name: /copy/i }));

    expect(await screen.findByText(/select the text above and copy it/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/your unsent comment/i)).toHaveValue('Please keep this');
  });

  it('shows no draft box when nothing was typed', async () => {
    mockApi({ [`GET ${STUDENT_URL}`]: () => ({ status: 404, body: { detail: 'Complaint not found.' } }) });
    render(<ComplaintComments complaintId={12} audience="student" />);
    expect(await screen.findByText(/comments aren't available for this complaint/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/your unsent comment/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /copy/i })).not.toBeInTheDocument();
  });

  it('keeps a draft typed on a long thread when loading more returns 404', async () => {
    const server = makeThread(150);
    const user = userEvent.setup();
    mockApi({
      [`GET ${STUDENT_URL}`]: (req) =>
        req.url.searchParams.get('offset') === '0'
          ? { body: server.slice(0, 100), headers: { 'X-Total-Count': '150' } }
          : { status: 404, body: { detail: 'Complaint not found.' } },
    });
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByRole('list', { name: /comments/i });
    await user.type(screen.getByLabelText(/add a comment/i), 'Half-written reply');
    await user.click(screen.getByRole('button', { name: /load more comments/i }));

    expect(await screen.findByText(/comments aren't available for this complaint/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/your unsent comment/i)).toHaveValue('Half-written reply');
    expect(screen.queryByText('Comment 1')).not.toBeInTheDocument();
  });

  it('works the same on the staff route', async () => {
    mockApi({
      [`GET ${STAFF_URL}`]: () => ({ body: restricted, headers: { 'X-Total-Count': '2' } }),
      [`POST ${STAFF_URL}`]: () => ({ status: 404, body: { detail: 'Complaint not found.' } }),
    });
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="staff" headingLevel={3} />);
    await screen.findByText('Restricted student message');
    await user.type(screen.getByLabelText(/add a comment/i), 'Staff draft');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    expect(await screen.findByLabelText(/your unsent comment/i)).toHaveValue('Staff draft');
    expect(screen.queryByText(/restricted/i)).not.toBeInTheDocument();
  });

  it('drops the kept draft when a different complaint is opened', async () => {
    mockApi({
      [`GET ${STUDENT_URL}`]: () => ({ body: restricted, headers: { 'X-Total-Count': '2' } }),
      [`POST ${STUDENT_URL}`]: () => ({ status: 404, body: { detail: 'Complaint not found.' } }),
      'GET /api/v1/complaints/13/comments': () => ({ body: [fromStaff(1, 'Thread thirteen')], headers: { 'X-Total-Count': '1' } }),
    });
    const user = userEvent.setup();
    const { rerender } = render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByText('Internal: restricted staff reply');
    await user.type(screen.getByLabelText(/add a comment/i), 'For twelve only');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await screen.findByLabelText(/your unsent comment/i);

    rerender(<ComplaintComments complaintId={13} audience="student" />);

    await screen.findByText('Thread thirteen');
    expect(screen.queryByText('For twelve only')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/your unsent comment/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/add a comment/i)).toHaveValue('');
  });

  it('does not retry the POST on its own', async () => {
    const api = accessLostOnPost();
    const user = userEvent.setup();
    render(<ComplaintComments complaintId={12} audience="student" />);
    await screen.findByText('Internal: restricted staff reply');
    await user.type(screen.getByLabelText(/add a comment/i), 'Once only');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    await screen.findByLabelText(/your unsent comment/i);
    expect(api.callsTo(`POST ${STUDENT_URL}`)).toHaveLength(1);
  });
});
