import { homePathForRole, AuthProvider, useAuth } from './context/AuthContext';
import { matchPath, Navigate, RouterProvider, useLocation } from './lib/router';
import { Suspense } from 'react';
import { PublicOnly, RequireAuth, SessionLoading } from './routes/guards';
import { lazyPage, RouteErrorBoundary, RouteLoading } from './routes/lazyRoutes';
// Sign-in and not-found stay in the initial bundle; every other page is
// downloaded the first time it is shown (inside its route guard).
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';

const RegisterPage = lazyPage(() => import('./pages/RegisterPage'));
const ForgotPasswordPage = lazyPage(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazyPage(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazyPage(() => import('./pages/VerifyEmailPage'));
const ResendVerificationPage = lazyPage(() => import('./pages/ResendVerificationPage'));
const StudentDashboard = lazyPage(() => import('./pages/StudentDashboard'));
const RaiseComplaintPage = lazyPage(() => import('./pages/RaiseComplaintPage'));
const MyComplaintsPage = lazyPage(() => import('./pages/MyComplaintsPage'));
const ComplaintDetailPage = lazyPage(() => import('./pages/ComplaintDetailPage'));
const ProfilePage = lazyPage(() => import('./pages/ProfilePage'));
const StaffDashboard = lazyPage(() => import('./pages/StaffDashboard'));
const AdminDashboard = lazyPage(() => import('./pages/AdminDashboard'));
const AdminComplaintsPage = lazyPage(() => import('./pages/AdminComplaintsPage'));
const AdminStaffPage = lazyPage(() => import('./pages/AdminStaffPage'));
const CampusFeedPage = lazyPage(() => import('./pages/CampusFeedPage'));
const HmcDashboard = lazyPage(() => import('./pages/HmcDashboard'));
const HmcMembersPage = lazyPage(() => import('./pages/HmcMembersPage'));

/**
 * Route table.
 *   /login, /register            public only
 *   /dashboard, /complaints/*, /feed    students
 *   /staff, /staff/residences, /staff/hmc-members    staff
 *   /hmc                         HMC committee accounts
 *   /admin, /admin/complaints, /admin/staff   admins
 *   /profile                     any signed-in user
 */
function RouteElement() {
  const { pathname } = useLocation();
  const { status, user } = useAuth();

  if (pathname === '/' || pathname === '') {
    if (status === 'restoring') return <SessionLoading />;
    return <Navigate to={user ? homePathForRole(user.role) : '/login'} />;
  }
  if (pathname === '/login') return <PublicOnly><LoginPage /></PublicOnly>;
  if (pathname === '/register') return <PublicOnly><RegisterPage /></PublicOnly>;
  if (pathname === '/forgot-password') return <PublicOnly><ForgotPasswordPage /></PublicOnly>;
  if (pathname === '/reset-password') return <ResetPasswordPage />;
  // The emailed verification link must work even if a session is already present.
  if (pathname === '/verify-email') return <VerifyEmailPage />;
  if (pathname === '/resend-verification') return <ResendVerificationPage />;

  if (pathname === '/dashboard') return <RequireAuth roles={['student']}><StudentDashboard /></RequireAuth>;
  if (pathname === '/complaints/new') return <RequireAuth roles={['student']}><RaiseComplaintPage /></RequireAuth>;
  if (pathname === '/complaints') return <RequireAuth roles={['student']}><MyComplaintsPage /></RequireAuth>;
  const detail = matchPath('/complaints/:id', pathname);
  if (detail && /^\d+$/.test(detail.id)) {
    return <RequireAuth roles={['student']}><ComplaintDetailPage id={Number(detail.id)} /></RequireAuth>;
  }
  if (pathname === '/feed') return <RequireAuth roles={['student']}><CampusFeedPage /></RequireAuth>;
  if (pathname === '/profile') return <RequireAuth><ProfilePage /></RequireAuth>;
  if (pathname === '/staff') return <RequireAuth roles={['staff']}><StaffDashboard /></RequireAuth>;
  if (pathname === '/staff/residences') return <RequireAuth roles={['staff']}><StaffDashboard view="residences" /></RequireAuth>;
  if (pathname === '/staff/hmc-members') return <RequireAuth roles={['staff']}><HmcMembersPage /></RequireAuth>;
  if (pathname === '/hmc') return <RequireAuth roles={['hmc']}><HmcDashboard /></RequireAuth>;
  if (pathname === '/admin') return <RequireAuth roles={['admin']}><AdminDashboard /></RequireAuth>;
  if (pathname === '/admin/complaints') return <RequireAuth roles={['admin']}><AdminComplaintsPage /></RequireAuth>;
  if (pathname === '/admin/staff') return <RequireAuth roles={['admin']}><AdminStaffPage /></RequireAuth>;

  return <NotFoundPage />;
}

export function AppRoutes() {
  const { pathname } = useLocation();
  return (
    <RouteErrorBoundary pathname={pathname}>
      <Suspense fallback={<RouteLoading />}>
        <RouteElement />
      </Suspense>
    </RouteErrorBoundary>
  );
}

export default function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </RouterProvider>
  );
}
