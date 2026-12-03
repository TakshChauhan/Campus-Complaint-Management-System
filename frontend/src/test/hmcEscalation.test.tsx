/**
 * HMC escalation flow (final): HMC committee accounts (role 'hmc') handle their wing
 * pair's Hostel complaints first and escalate to Hostel staff; Hostel staff link
 * HMC accounts to wing pairs; students and staff see who is handling a complaint.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { setStoredToken } from '../api/client';
import type { HmcComplaintDetail, HmcComplaintItem, HmcGroupMembers } from '../api/hmc';
import { DEPARTMENTS, HOSTEL_DEPARTMENT_ID, makeStaffScope, makeToken, makeUser, mockApi } from './mockApi';
import type { UserSafeResponse } from '../types';

function renderAt(path: string) {
  setStoredToken(makeToken());
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const hmcUser = makeUser({ id: 40, name: 'HMC OHM A-B Floor 2', email: 'hmc.ohm.ab2@dau.ac.in', role: 'hmc' });
const GROUP = { id: 7, name: 'Old Hostel for Men Floor 2 HMC Wings A-B', hostel_id: 1, hostel_name: 'Old Hostel for Men', wings: ['A', 'B'], floor_name: 'Floor 2', is_active: true };

const item: HmcComplaintItem = {
  id: 91, title: 'Tube light flickering in corridor', description_preview: 'The corridor light near room 214 flickers.',
  status: 'submitted', is_public: false, handling_level: 'hmc', hmc_group_id: 7, hmc_group_label: 'Wings A–B · Floor 2',
  hostel: 'Old Hostel for Men', wing: 'Wing B', floor: 'Floor 2',
  created_at: '2026-11-30T05:00:00Z', updated_at: '2026-11-30T05:00:00Z', resolved_at: null, escalated_at: null,
};
const detail: HmcComplaintDetail = {
  ...item, description: 'The corridor light near room 214 flickers all night.', department_name: 'Hostel',
  reopen_count: 0, escalation_reason: null, can_act: true,
};

function hmcHandlers(extra: Record<string, (req: { body: unknown; url: URL }) => { status?: number; body?: unknown; headers?: Record<string, string> }> = {}) {
  return {
    'GET /api/v1/users/me': () => ({ body: hmcUser }),
    'GET /api/v1/hmc-member/me': () => ({ body: { groups: [GROUP] } }),
    'GET /api/v1/hmc-member/complaints': () => ({ body: [item], headers: { 'X-Total-Count': '1' } }),
    'GET /api/v1/hmc-member/complaints/91': () => ({ body: detail }),
    'GET /api/v1/complaints/91/history': () => ({ body: [] }),
    ...extra,
  };
}

const mainNav = () => screen.getByRole('navigation', { name: 'Main' });
const navLabels = () => within(mainNav()).getAllByRole('link').map((link) => link.textContent);

describe('HMC committee account', () => {
  it('lands on HMC Complaints with only that menu item and the "HMC member" role', async () => {
    mockApi(hmcHandlers());
    renderAt('/');
    await waitFor(() => expect(window.location.pathname).toBe('/hmc'));
    expect(await screen.findByRole('heading', { name: 'HMC Complaints', level: 1 })).toBeInTheDocument();
    expect(navLabels()).toEqual(['HMC Complaints']);
    expect(screen.getByRole('link', { name: /HMC OHM A-B Floor 2, HMC member\. Open profile/ })).toBeInTheDocument();
    expect(await screen.findByText('Old Hostel for Men — Wings A–B · Floor 2')).toBeInTheDocument();
    expect(await screen.findByText(/Tube light flickering in corridor/)).toBeInTheDocument();
    expect(screen.getByText(/Private/)).toBeInTheDocument(); // private complaints reach HMC too
  });

  it('updates the status with a remark', async () => {
    const user = userEvent.setup();
    const api = mockApi(hmcHandlers({
      'PATCH /api/v1/hmc-member/complaints/91/status': () => ({ body: { ...detail, status: 'in_progress' } }),
    }));
    renderAt('/hmc');
    await user.click(await screen.findByRole('button', { name: /Tube light flickering/ }));
    await user.type(await screen.findByLabelText('Remark (required)'), 'Electrician called.');
    await user.click(screen.getByRole('button', { name: 'Save status update' }));
    await waitFor(() => expect(api.callsTo('PATCH /api/v1/hmc-member/complaints/91/status')).toHaveLength(1));
    expect(api.callsTo('PATCH /api/v1/hmc-member/complaints/91/status')[0].body).toEqual({ status: 'in_progress', remark: 'Electrician called.' });
    expect(await screen.findByText('Status changed to in progress.')).toBeInTheDocument();
  });

  it('escalates with a reason; afterwards the complaint is read-only for HMC', async () => {
    const user = userEvent.setup();
    const api = mockApi(hmcHandlers({
      'POST /api/v1/hmc-member/complaints/91/escalate': () => ({
        body: { ...detail, handling_level: 'staff', can_act: false, escalated_at: '2026-11-30T06:00:00Z', escalation_reason: 'Needs the estate electrician.' },
      }),
    }));
    renderAt('/hmc');
    await user.click(await screen.findByRole('button', { name: /Tube light flickering/ }));
    const escalate = await screen.findByRole('button', { name: 'Escalate to hostel staff' });
    expect(escalate).toBeDisabled(); // reason required
    await user.type(screen.getByLabelText('Reason (required)'), 'Needs the estate electrician.');
    await user.click(escalate);
    await waitFor(() => expect(api.callsTo('POST /api/v1/hmc-member/complaints/91/escalate')).toHaveLength(1));
    expect(api.callsTo('POST /api/v1/hmc-member/complaints/91/escalate')[0].body).toEqual({ reason: 'Needs the estate electrician.' });
    expect(await screen.findByText(/Reason: Needs the estate electrician\./)).toBeInTheDocument();
    expect(screen.getByText('Escalated to hostel staff')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Escalate to hostel staff' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save status update' })).not.toBeInTheDocument();
  });

  it('explains when no wing pair is linked yet', async () => {
    mockApi(hmcHandlers({ 'GET /api/v1/hmc-member/me': () => ({ body: { groups: [] } }) }));
    renderAt('/hmc');
    expect(await screen.findByText('No wing pair is linked to this account yet')).toBeInTheDocument();
  });

  it('cannot open staff or student pages', async () => {
    mockApi(hmcHandlers());
    renderAt('/staff');
    expect(await screen.findByText(/Your role doesn't include access to this page/)).toBeInTheDocument();
  });
});

describe('Hostel staff and admin', () => {
  const warden = makeUser({ id: 5, name: 'Meera Iyer', role: 'staff', department_id: HOSTEL_DEPARTMENT_ID });
  const groups: HmcGroupMembers[] = [
    { group: GROUP, members: [{ id: 40, name: 'HMC OHM A-B Floor 2', email: 'hmc.ohm.ab2@dau.ac.in', is_active: true }] },
    { group: { ...GROUP, id: 8, name: 'Old Hostel for Men Floor 2 HMC Wings C-D', wings: ['C', 'D'] }, members: [] },
  ];
  const staffHandlers = (u: UserSafeResponse, extra = {}) => ({
    'GET /api/v1/users/me': () => ({ body: u }),
    'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
    'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(u.department_id ?? null, [1]) }),
    'GET /api/v1/hmc-groups': () => ({ body: groups }),
    'GET /api/v1/hmc-groups/accounts': () => ({
      body: [
        { id: 40, name: 'HMC OHM A-B Floor 2', email: 'hmc.ohm.ab2@dau.ac.in', is_active: true },
        { id: 41, name: 'HMC OHM C-D Floor 2', email: 'hmc.ohm.cd2@dau.ac.in', is_active: true },
      ],
    }),
    ...extra,
  });

  it('Hostel staff link and remove HMC accounts on the HMC Members page', async () => {
    const user = userEvent.setup();
    const api = mockApi(staffHandlers(warden, {
      'POST /api/v1/hmc-groups/8/members': () => ({ status: 201, body: groups[1] }),
      'POST /api/v1/hmc-groups/7/members/40/remove': () => ({ status: 204 }),
    }));
    renderAt('/staff/hmc-members');
    await waitFor(() => expect(within(mainNav()).getByRole('link', { name: 'HMC Members' })).toHaveAttribute('aria-current', 'page'));
    expect(within(mainNav()).getByRole('link', { name: 'Complaint Management' })).not.toHaveAttribute('aria-current');
    expect(await screen.findByText('None — complaints go to hostel staff')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('HMC account for Old Hostel for Men — Wings C–D · Floor 2'), '41');
    const linkRow = screen.getByLabelText('HMC account for Old Hostel for Men — Wings C–D · Floor 2').closest('div') as HTMLElement;
    await user.click(within(linkRow).getByRole('button', { name: 'Link' }));
    await waitFor(() => expect(api.callsTo('POST /api/v1/hmc-groups/8/members')).toHaveLength(1));
    expect(api.callsTo('POST /api/v1/hmc-groups/8/members')[0].body).toEqual({ user_id: 41 });

    await user.click(screen.getByRole('button', { name: 'Remove HMC OHM A-B Floor 2 from Old Hostel for Men — Wings A–B · Floor 2' }));
    await waitFor(() => expect(api.callsTo('POST /api/v1/hmc-groups/7/members/40/remove')).toHaveLength(1));
  });

  it('IT staff do not get the HMC Members item', async () => {
    const api = mockApi(staffHandlers(makeUser({ id: 6, name: 'Kiran Rao', role: 'staff', department_id: 2 }), {
      'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(2) }),
    }));
    renderAt('/staff');
    await waitFor(() => expect(api.callsTo('GET /api/v1/staff/me/hostels').length).toBeGreaterThan(0));
    await waitFor(() => expect(navLabels()).toEqual(['Complaint Management', 'Campus Feed']));
  });

  it('admins manage HMC members on Staff & Hostel Management', async () => {
    mockApi({
      ...staffHandlers(makeUser({ id: 9, name: 'Admin User', role: 'admin' })),
      'GET /api/v1/admin/staff': () => ({ body: [] }),
      'GET /api/v1/locations/hostels': () => ({ body: [] }),
    });
    renderAt('/admin/staff');
    expect(await screen.findByRole('table', { name: 'HMC members' })).toBeInTheDocument();
  });

  it('staff see that a complaint was escalated by HMC, with the reason', async () => {
    const user = userEvent.setup();
    const queueItem = {
      id: 91, title: 'Tube light flickering in corridor', description_preview: 'Flickers.', department_id: 1,
      department_name: 'Hostel', status: 'submitted', created_at: '2026-11-30T05:00:00Z', updated_at: '2026-11-30T06:00:00Z',
      resolved_at: null, floor_id: 3, hostel: 'Old Hostel for Men', wing: 'Wing B', floor: 'Floor 2', escalated_at: '2026-11-30T06:00:00Z',
    };
    mockApi(staffHandlers(warden, {
      'GET /api/v1/staff/complaints': () => ({ body: [queueItem], headers: { 'X-Total-Count': '1' } }),
      'GET /api/v1/staff/complaints/91': () => ({
        body: { ...queueItem, description: 'Flickers all night.', is_public: false, reopen_count: 0, handling_level: 'staff',
          hmc_group_label: 'Wings A–B · Floor 2', escalation_reason: 'Needs the estate electrician.' },
      }),
      'GET /api/v1/complaints/91/history': () => ({ body: [] }),
    }));
    renderAt('/staff');
    expect(await screen.findByText('Escalated by HMC')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Tube light flickering/ }));
    expect(await screen.findByText('Escalated by HMC (Wings A–B · Floor 2)')).toBeInTheDocument();
    expect(screen.getByText('Needs the estate electrician.')).toBeInTheDocument();
  });
});

describe('Student', () => {
  it('sees who is handling a Hostel complaint', async () => {
    mockApi({
      'GET /api/v1/users/me': () => ({ body: makeUser() }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/91': () => ({
        body: { id: 91, title: 'Tube light flickering', description: 'Flickers all night.', department_id: 1, department_name: 'Hostel',
          created_by_id: 1, status: 'submitted', created_at: '2026-11-30T05:00:00Z', handling_level: 'hmc', hmc_group_label: 'Wings A–B · Floor 2' },
      }),
      'GET /api/v1/complaints/91/history': () => ({ body: [] }),
    });
    renderAt('/complaints/91');
    expect(await screen.findByText('HMC — Wings A–B · Floor 2')).toBeInTheDocument();
  });
});
