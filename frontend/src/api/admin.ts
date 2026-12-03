import { apiFetch, apiRequest } from './client';
import {
  AdminMetricsSummary,
  FeedbackMetricsResponse,
  DailyComplaintActivity,
  ResolutionMetricsResponse,
  AdminStaffListItem,
  StaffHostelAssignmentUpdate,
  CoverageGapItem,
} from '../types';

/**
 * Fetch rolling-average resolution metrics.
 * Backend contract: GET /api/v1/admin/metrics/resolution?window_days=30
 */
export async function getResolutionMetricsApi(
  windowDays = 30,
  departmentId?: number,
  signal?: AbortSignal
): Promise<ResolutionMetricsResponse> {
  const params = new URLSearchParams();
  if (windowDays) params.set('window_days', String(windowDays));
  if (departmentId) params.set('department_id', String(departmentId));
  const qs = params.toString();
  return apiFetch<ResolutionMetricsResponse>(`/admin/metrics/resolution${qs ? `?${qs}` : ''}`, { signal });
}

/**
 * Fetch the comprehensive admin metrics summary (status counts, department breakdown, and resolution metrics).
 * Backend contract: GET /api/v1/admin/metrics/summary
 */
export async function getAdminMetricsSummaryApi(
  signal?: AbortSignal
): Promise<AdminMetricsSummary> {
  return apiFetch<AdminMetricsSummary>('/admin/metrics/summary', { signal });
}

/**
 * Fetch all staff members with their department and assigned hostels.
 * Backend contract: GET /api/v1/admin/staff
 */
export async function getAdminStaffApi(
  signal?: AbortSignal
): Promise<AdminStaffListItem[]> {
  return apiFetch<AdminStaffListItem[]>('/admin/staff', { signal });
}

/**
 * Replace a staff member's assigned hostels.
 * Backend contract: PUT /api/v1/admin/staff/{staff_id}/hostels
 */
export async function updateStaffHostelsApi(
  staffId: number,
  payload: StaffHostelAssignmentUpdate
): Promise<AdminStaffListItem> {
  return apiFetch<AdminStaffListItem>(`/admin/staff/${staffId}/hostels`, {
    method: 'PUT',
    body: payload,
  });
}

/**
 * Fetch hostels with open complaints and no assigned staff.
 * Backend contract: GET /api/v1/admin/coverage-gaps
 */
export function getCoverageGapsApi(signal?: AbortSignal): Promise<CoverageGapItem[]> {
  return apiFetch<CoverageGapItem[]>('/admin/coverage-gaps', { signal });
}

// ------------------------------------------------------------------ complaint search (admin, read-only)

export interface AdminComplaintListItem {
  id: number;
  title: string;
  description_preview: string;
  department_id: number;
  department_name: string;
  status: string;
  is_public: boolean;
  student_name: string;
  student_email: string;
  hostel: string | null;
  wing: string | null;
  floor: string | null;
  reopen_count: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  handling_level?: 'hmc' | 'staff';
  escalated_at?: string | null;
}

export interface AdminComplaintDetail extends AdminComplaintListItem {
  description: string;
  visibility_scope: string;
  publication_status: string;
  hmc_group_label?: string | null;
  escalation_reason?: string | null;
}

export interface AdminComplaintQuery {
  q?: string;
  status?: string;
  department_id?: number;
  hostel_id?: number;
  visibility?: 'private' | 'public';
  date_from?: string;
  date_to?: string;
  sort?: 'newest' | 'oldest' | 'updated';
  limit?: number;
  offset?: number;
}

/** GET /api/v1/admin/complaints — all departments; total in X-Total-Count. */
export async function getAdminComplaintsApi(
  query: AdminComplaintQuery,
  signal?: AbortSignal,
): Promise<{ items: AdminComplaintListItem[]; total: number | null }> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (key === 'sort' && value === 'newest') continue;
    params.set(key, String(value));
  }
  const { data, headers } = await apiRequest<AdminComplaintListItem[]>(`/admin/complaints?${params.toString()}`, { signal });
  const raw = headers.get('X-Total-Count');
  return { items: data, total: raw !== null && /^\d+$/.test(raw) ? Number(raw) : null };
}

export function getAdminComplaintApi(id: number, signal?: AbortSignal): Promise<AdminComplaintDetail> {
  return apiFetch<AdminComplaintDetail>(`/admin/complaints/${id}`, { signal });
}

// --- Sign-up codes for staff and HMC member accounts ---

export type SignupCodeKind = 'staff' | 'hmc';

export interface SignupCodeStatus {
  account_type: SignupCodeKind;
  active: boolean;
  created_at: string | null;
  created_by_name: string | null;
}

export interface SignupCodeIssued {
  account_type: SignupCodeKind;
  code: string;
  created_at: string;
}

export function getSignupCodesApi(): Promise<SignupCodeStatus[]> {
  return apiFetch<SignupCodeStatus[]>('/admin/signup-codes');
}

export function generateSignupCodeApi(kind: SignupCodeKind): Promise<SignupCodeIssued> {
  return apiFetch<SignupCodeIssued>(`/admin/signup-codes/${kind}/generate`, { method: 'POST' });
}

export function disableSignupCodeApi(kind: SignupCodeKind): Promise<void> {
  return apiFetch<void>(`/admin/signup-codes/${kind}/disable`, { method: 'POST' });
}


/**
 * Fetch overall and department-wise feedback rating metrics.
 * Backend contract: GET /api/v1/admin/metrics/feedback
 */
export async function getFeedbackMetricsApi(
  signal?: AbortSignal
): Promise<FeedbackMetricsResponse> {
  return apiFetch<FeedbackMetricsResponse>('/admin/metrics/feedback', {
    signal,
  });
}
/**
 * Complaints submitted per day, for the admin activity heatmap.
 * Backend contract: GET /api/v1/admin/metrics/daily?days=182
 */
export async function getDailyComplaintActivityApi(days = 182, signal?: AbortSignal): Promise<DailyComplaintActivity> {
  return apiFetch<DailyComplaintActivity>(`/admin/metrics/daily?days=${days}`, { signal });
}
