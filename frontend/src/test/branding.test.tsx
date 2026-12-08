import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import App from '../App';
import { setStoredToken } from '../api/client';
import { BrandLockup, BrandMark } from '../components/brand/BrandMark';
import { PageHeader } from '../components/ui';
import { DEPARTMENTS, makeToken, makeUser, mockApi } from './mockApi';

describe('CCMS brand', () => {
  it('draws the mark as decorative SVG with a unique cut-out mask per instance', () => {
    const { container } = render(
      <>
        <BrandMark />
        <BrandMark tone="dark" />
      </>,
    );
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(2);
    svgs.forEach((svg) => expect(svg).toHaveAttribute('aria-hidden', 'true'));
    const ids = [...container.querySelectorAll('mask')].map((m) => m.id);
    expect(new Set(ids).size).toBe(2);
    ids.forEach((id) => expect(container.querySelector(`path[mask="url(#${id})"]`)).not.toBeNull());
  });

  it('spells out CCMS and the tagline as real text', () => {
    render(<BrandLockup />);
    expect(screen.getByText('CCMS')).toBeInTheDocument();
    expect(screen.getByText('Report. Resolve. Improve.')).toBeInTheDocument();
  });

  it('shows the CCMS lockup and keeps the DAU identity on the sign-in page', async () => {
    mockApi({});
    window.history.replaceState(null, '', '/login');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    const brand = document.querySelector('.auth-panel__brand') as HTMLElement;
    expect(within(brand).getByText('CCMS')).toBeInTheDocument();
    expect(within(brand).getByRole('img', { name: 'Dhirubhai Ambani University' })).toBeInTheDocument();
    const intro = screen.getByRole('region', { name: 'About CCMS' });
    expect(within(intro).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Report\./),
      expect.stringMatching(/^Resolve\./),
      expect.stringMatching(/^Improve\./),
    ]);
  });

  it('brands the sidebar and draws the student main action as the gold call-to-action', async () => {
    mockApi({
      'GET /api/v1/users/me': () => ({ body: makeUser({ role: 'student' }) }),
      'GET /api/v1/departments': () => ({ body: DEPARTMENTS }),
      'GET /api/v1/complaints/mine/summary': () => ({ body: { total: 0, submitted: 0, in_progress: 0, resolved: 0, rejected: 0, reopened: 0, closed: 0 } }),
      'GET /api/v1/complaints/mine': () => ({ body: { items: [], total: 0, limit: 5, offset: 0 } }),
    });
    setStoredToken(makeToken());
    window.history.replaceState(null, '', '/dashboard');
    render(<App />);
    const home = (await screen.findAllByRole('link', { name: 'CCMS home' }))[0];
    expect(within(home).getByText('CCMS')).toBeInTheDocument();
    expect(within(home).getByText('Dhirubhai Ambani University')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const cta = within(nav).getByRole('link', { name: 'Raise Complaint' });
    expect(cta).toHaveClass('shell-nav__link--cta');
    expect(within(nav).getAllByRole('link').filter((a) => a.classList.contains('shell-nav__link--cta'))).toHaveLength(1);
  });
});

describe('PageHeader', () => {
  it('renders the section label, title and description in order', () => {
    render(<PageHeader eyebrow="Staff workspace" title="Complaints" description="IT Services" />);
    const header = document.querySelector('header.page-header') as HTMLElement;
    expect(header.textContent).toBe('Staff workspaceComplaintsIT Services');
    expect(screen.getByRole('heading', { level: 1, name: 'Complaints' })).toBeInTheDocument();
  });

  it('leaves out the optional parts when not given', () => {
    render(<PageHeader title="Profile" />);
    expect(document.querySelector('.page-header__eyebrow')).toBeNull();
    expect(document.querySelector('.page-header__description')).toBeNull();
  });
});
