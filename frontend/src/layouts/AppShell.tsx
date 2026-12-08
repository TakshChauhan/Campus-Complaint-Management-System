import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from '../lib/router';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Icon, IconName } from '../components/ui';
import { BrandLockup } from '../components/brand/BrandMark';
import { getMyHostelScopeApi } from '../api/staff';
import { ROLE_LABELS } from '../lib/format';
import { UserRole } from '../types';
import './AppShell.css';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Also highlight for these path prefixes. */
  match?: (path: string) => boolean;
  /** Staff only: shown only once the backend confirms Hostel-department scope. */
  hostelStaffOnly?: boolean;
  /** The role's main action, drawn as the gold call-to-action. */
  cta?: boolean;
}

const STAFF_RESIDENCES = '/staff/residences';
const STAFF_HMC_MEMBERS = '/staff/hmc-members';

// The Campus Feed is shown to students only.
const NAV_BY_ROLE: Record<UserRole, NavItem[]> = {
  student: [
    { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { to: '/feed', label: 'Campus Feed', icon: 'building' },
    { to: '/complaints/new', label: 'Raise Complaint', icon: 'plus', cta: true },
    {
      to: '/complaints',
      label: 'My Complaints',
      icon: 'list',
      match: (p) => p === '/complaints' || (/^\/complaints\/\d+$/.test(p)),
    },
  ],
  staff: [
    {
      to: '/staff',
      label: 'Complaint Management',
      icon: 'list',
      match: (p) => p === '/staff' || (p.startsWith('/staff/') && p !== STAFF_RESIDENCES && p !== STAFF_HMC_MEMBERS),
    },
    { to: STAFF_RESIDENCES, label: 'Residence Verification', icon: 'shield', hostelStaffOnly: true },
    { to: STAFF_HMC_MEMBERS, label: 'HMC Members', icon: 'user', hostelStaffOnly: true },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard', icon: 'dashboard' },
    { to: '/admin/complaints', label: 'Complaint Management', icon: 'list' },
    { to: '/admin/staff', label: 'Staff & Hostel Management', icon: 'shield' },
  ],
  // HMC committee accounts handle complaints of their wing pair only.
  hmc: [{ to: '/hmc', label: 'HMC Complaints', icon: 'list' }],
};

/** Up to two initials for the account badge ("Riya Shah" -> "RS"). */
export function initialsFor(name: string | null | undefined, email?: string | null): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? email ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, notice, clearNotice } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  // Residence Verification is offered only to Hostel-department staff. The
  // backend scope route decides; while it loads or if it fails the item stays
  // hidden (fail closed). The backend enforces the same rule on the route.
  const [hostelStaff, setHostelStaff] = useState(false);
  const userId = user?.id;
  const isStaff = user?.role === 'staff';

  useEffect(() => {
    setHostelStaff(false);
    if (!isStaff) return;
    const controller = new AbortController();
    getMyHostelScopeApi(controller.signal)
      .then((scope) => {
        if (!controller.signal.aborted) setHostelStaff(scope.hostel_scoped);
      })
      .catch(() => {
        // Keep the item hidden; the staff page shows its own scope error.
      });
    return () => controller.abort();
  }, [userId, isStaff]);

  // Close the mobile drawer on navigation.
  useEffect(() => setDrawerOpen(false), [pathname]);

  // Escape closes the drawer; focus moves into it on open and back on close.
  useEffect(() => {
    if (!drawerOpen) return;
    const firstLink = drawerRef.current?.querySelector<HTMLElement>('a, button');
    firstLink?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const menuButton = menuButtonRef.current;
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      menuButton?.focus();
    };
  }, [drawerOpen]);

  if (!user) return null;
  const items = NAV_BY_ROLE[user.role].filter((item) => !item.hostelStaffOnly || hostelStaff);
  const roleLabel = ROLE_LABELS[user.role];
  const onProfile = pathname === '/profile';

  const handleLogout = () => {
    logout('signed_out');
    navigate('/login', { replace: true });
  };

  const isActive = (item: NavItem) => (item.match ? item.match(pathname) : pathname === item.to);

  const nav = (
    <>
      <nav className="shell-nav" aria-label="Main">
        <ul>
          {items.map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                className={['shell-nav__link', item.cta && 'shell-nav__link--cta', isActive(item) && 'is-active']
                  .filter(Boolean)
                  .join(' ')}
                aria-current={isActive(item) ? 'page' : undefined}
              >
                <Icon name={item.icon} size={20} />
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="shell-user">
        <Link
          to="/profile"
          className={['shell-account', onProfile && 'is-active'].filter(Boolean).join(' ')}
          aria-current={onProfile ? 'page' : undefined}
          aria-label={`${user.name}, ${roleLabel}. Open profile`}
          title="Open profile"
        >
          <span className="shell-account__avatar" aria-hidden="true">
            {initialsFor(user.name, user.email)}
          </span>
          <span className="shell-user__info">
            <span className="shell-user__name">{user.name}</span>
            <span className="shell-user__role">{roleLabel}</span>
          </span>
          <Icon name="chevronRight" size={16} className="shell-account__chevron" />
        </Link>
        <button type="button" className="shell-nav__link shell-nav__logout" onClick={handleLogout}>
          <Icon name="logout" size={20} />
          <span>Sign out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <aside className="shell-sidebar">
        <Link to={items[0].to} className="shell-brand" aria-label="CCMS home">
          <BrandLockup tone="dark" size={40} secondary="Dhirubhai Ambani University" />
        </Link>
        {nav}
      </aside>

      <header className="shell-topbar">
        <Link to={items[0].to} className="shell-brand shell-brand--compact" aria-label="CCMS home">
          <BrandLockup tone="dark" size={32} secondary="DAU campus complaints" />
        </Link>
        <button
          ref={menuButtonRef}
          type="button"
          className="shell-menu-btn"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          aria-controls="shell-drawer"
        >
          <Icon name="menu" size={22} />
        </button>
      </header>

      {drawerOpen ? (
        <div className="shell-drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
      ) : null}
      <div
        id="shell-drawer"
        ref={drawerRef}
        className={['shell-drawer', drawerOpen && 'is-open'].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        hidden={!drawerOpen}
      >
        <div className="shell-drawer__head">
          <BrandLockup tone="dark" size={34} />
          <button type="button" className="shell-menu-btn" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
            <Icon name="close" size={22} />
          </button>
        </div>
        {nav}
      </div>

      <main className="shell-main" id="main" tabIndex={-1}>
        <div className="shell-content">
          {notice === 'switched_account' ? (
            <Alert
              tone="warning"
              title="Account changed in another tab"
              className="mb-6"
              action={
                <Button size="sm" variant="secondary" onClick={clearNotice}>
                  Dismiss
                </Button>
              }
            >
              This browser is now signed in as {user.name} ({user.email}). Every tab uses that account, so
              anything you had not submitted in this tab was discarded.
            </Alert>
          ) : null}
          {children}
        </div>
      </main>
    </div>
  );
}
