/**
 * Final release sidebar: role-based navigation labels, the bottom-left account
 * block that opens /profile (no separate Profile item), Residence Verification
 * only for Hostel-department staff, and the mobile drawer.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { setStoredToken } from '../api/client';
import { initialsFor } from '../layouts/AppShell';
import { DEPARTMENTS, HOSTEL_DEPARTMENT_ID, makeStaffScope, makeToken, makeUser, mockApi } from './mockApi';
import type { UserSafeResponse } from '../types';

function renderAt(path: string) {
  setStoredToken(makeToken());
  window.history.replaceState(null, '', path);
  return render(<App />);
}

function setup(user: UserSafeResponse, extra: Record<string, () => { status?: number; body?: unknown }> = {}) {
  return mockApi({
    'GET /api/v1/users/me': () => ({ body: user }),
    'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
    ...extra,
  });
}

const mainNav = () => screen.getByRole('navigation', { name: 'Main' });
const navLabels = () => within(mainNav()).getAllByRole('link').map((link) => link.textContent);
const accountLink = () => screen.getByRole('link', { name: /Open profile/ });

const hostelStaff = makeUser({ id: 5, name: 'Meera Iyer', role: 'staff', department_id: HOSTEL_DEPARTMENT_ID });
const itStaff = makeUser({ id: 6, name: 'Kiran Rao', role: 'staff', department_id: 2 });
const admin = makeUser({ id: 9, name: 'Admin User', role: 'admin' });

describe('Sidebar navigation for each role', () => {
  it('student: four items in order, no Profile item, and an account block that opens Profile', async () => {
    const user = userEvent.setup();
    setup(makeUser());
    renderAt('/dashboard');

    await waitFor(() => expect(navLabels()).toEqual(['Dashboard', 'Campus Feed', 'Raise Complaint', 'My Complaints']));
    expect(within(mainNav()).queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
    expect(within(mainNav()).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');

    const account = accountLink();
    expect(account).toHaveAccessibleName('Aarav Patel, Student. Open profile');
    expect(account).toHaveTextContent('AP');
    expect(account).toHaveTextContent('Aarav Patel');
    // The name is shown once in the sidebar (no duplicated account info).
    const sidebar = document.querySelector('.shell-sidebar') as HTMLElement;
    expect(within(sidebar).getAllByText('Aarav Patel')).toHaveLength(1);

    await user.click(account);
    expect(window.location.pathname).toBe('/profile');
    expect(await screen.findByRole('heading', { name: 'Profile', level: 1 })).toBeInTheDocument();
    expect(accountLink()).toHaveAttribute('aria-current', 'page');
    expect(within(mainNav()).queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
    // Sign out stays next to the account block.
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('student: My Complaints stays highlighted on a complaint detail page', async () => {
    setup(makeUser());
    renderAt('/complaints/12');
    await waitFor(() =>
      expect(within(mainNav()).getByRole('link', { name: 'My Complaints' })).toHaveAttribute('aria-current', 'page'),
    );
  });

  it('Hostel staff: Complaint Management, Residence Verification, HMC Members, Campus Feed with correct highlighting', async () => {
    const user = userEvent.setup();
    setup(hostelStaff, { 'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(HOSTEL_DEPARTMENT_ID, [1]) }) });
    renderAt('/staff');

    await waitFor(() =>
      expect(navLabels()).toEqual(['Complaint Management', 'Residence Verification', 'HMC Members', 'Campus Feed']),
    );
    expect(within(mainNav()).getByRole('link', { name: 'Complaint Management' })).toHaveAttribute('aria-current', 'page');

    await user.click(within(mainNav()).getByRole('link', { name: 'Residence Verification' }));
    expect(window.location.pathname).toBe('/staff/residences');
    expect(within(mainNav()).getByRole('link', { name: 'Residence Verification' })).toHaveAttribute('aria-current', 'page');
    expect(within(mainNav()).getByRole('link', { name: 'Complaint Management' })).not.toHaveAttribute('aria-current');
    expect(accountLink()).toHaveAccessibleName('Meera Iyer, Staff. Open profile');
  });

  it('non-Hostel staff never get Residence Verification, even after the scope loads', async () => {
    const api = setup(itStaff, { 'GET /api/v1/staff/me/hostels': () => ({ body: makeStaffScope(2) }) });
    renderAt('/staff');

    await waitFor(() => expect(api.callsTo('GET /api/v1/staff/me/hostels').length).toBeGreaterThan(0));
    await waitFor(() => expect(navLabels()).toEqual(['Complaint Management', 'Campus Feed']));
    expect(screen.queryByRole('link', { name: 'Residence Verification' })).not.toBeInTheDocument();
  });

  it('keeps Residence Verification hidden when the staff scope cannot be loaded (fails closed)', async () => {
    setup(hostelStaff, { 'GET /api/v1/staff/me/hostels': () => ({ status: 500, body: { detail: 'Server error' } }) });
    renderAt('/staff');
    await waitFor(() => expect(navLabels()).toEqual(['Complaint Management', 'Campus Feed']));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('link', { name: 'Residence Verification' })).not.toBeInTheDocument();
  });

  it('admin: Dashboard, Complaint Management, Staff & Hostel Management, Campus Feed', async () => {
    const api = setup(admin);
    renderAt('/admin/staff');
    await waitFor(() =>
      expect(navLabels()).toEqual(['Dashboard', 'Complaint Management', 'Staff & Hostel Management', 'Campus Feed']),
    );
    expect(within(mainNav()).getByRole('link', { name: 'Staff & Hostel Management' })).toHaveAttribute('aria-current', 'page');
    expect(within(mainNav()).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
    expect(accountLink()).toHaveAccessibleName('Admin User, Administrator. Open profile');
    expect(api.callsTo('GET /api/v1/staff/me/hostels')).toHaveLength(0);
  });
});

describe('Mobile drawer', () => {
  it('opens with the same items and account block, moves focus in, and closes with Escape', async () => {
    const user = userEvent.setup();
    setup(makeUser());
    renderAt('/dashboard');

    const menuButton = await screen.findByRole('button', { name: 'Open menu' });
    await user.click(menuButton);
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(drawer).getAllByRole('link', { name: /Open profile/ })).toHaveLength(1);
    expect(within(drawer).getByRole('link', { name: 'My Complaints' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
    expect(drawer.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();

    // The drawer's account block navigates to Profile and closes the drawer.
    await user.click(menuButton);
    await user.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: /Open profile/ }));
    expect(window.location.pathname).toBe('/profile');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument());
  });
});

describe('initialsFor', () => {
  it('uses the first and last word, or the first two letters', () => {
    expect(initialsFor('Riya Shah')).toBe('RS');
    expect(initialsFor('  Kabir  Dev  Mehta ')).toBe('KM');
    expect(initialsFor('Admin')).toBe('AD');
    expect(initialsFor('', 'x@dau.ac.in')).toBe('X@');
  });
});
