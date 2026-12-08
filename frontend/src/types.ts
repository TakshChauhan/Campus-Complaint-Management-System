// TypeScript interfaces matching the CCMS FastAPI backend schema contracts (docs/API_CONTRACT.md)

/** 'hmc' = Hostel Management Committee account (committee email), see docs/HMC_GROUP_POLICY.md §7. */
export type UserRole = 'student' | 'staff' | 'admin' | 'hmc';

/** Who handles a complaint: the HMC member of its wing pair, or staff. */
export type HandlingLevel = 'hmc' | 'staff';

export interface UserSafeResponse {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  email_verified: boolean;
  email_verified_at: string | null;
  email_verification_required?: boolean;
  google_linked?: boolean;
  has_password?: boolean | null;
  message?: string | null;
  department_id: number | null;
  created_at: string;
}

export interface GoogleLinkExchangeResponse {
  message: string;
  user: UserSafeResponse;
}

export interface GoogleLinkStatusResponse {
  linked: boolean;
  email: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: UserSafeResponse;
}

export interface Department {
  id: number;
  name: string;
  description: string | null;
  is_active: boolean;
}

export interface DepartmentSuggestionItem {
  department_id: number;
  department_name: string;
  confidence_score: number;
  rationale?: string | null;
}

export type SuggestionStatus = 'provisional_advisory' | 'uncertain' | 'error_fallback';

export interface DepartmentSuggestionResponse {
  status: SuggestionStatus;
  version: string;
  suggestions: DepartmentSuggestionItem[];
  disclaimer: string;
}

export interface FloorNode {
  id: number;
  code: string;
  name: string;
}

export interface WingNode {
  id: number;
  code: string;
  name: string;
  floors: FloorNode[];
}

export interface HostelNode {
  id: number;
  code: string;
  name: string;
  wings: WingNode[];
}

export interface AdminStaffHostel {
  id: number;
  code: string;
  name: string;
}

export interface AdminStaffListItem {
  id: number;
  name: string;
  email: string;
  department_id: number | null;
  department_name: string | null;
  hostels: AdminStaffHostel[];
}

export interface StaffHostelAssignmentUpdate {
  hostel_ids: number[];
}

export type ResidenceStatus = 'pending' | 'verified' | 'rejected';

export interface MyResidence {
  floor_id: number;
  hostel: string;
  wing: string;
  floor: string;
  status: ResidenceStatus;
  remark: string | null;
}

export interface ResidenceUpdatePayload {
  floor_id: number;
}

export interface ComplaintLocation {
  hostel: string;
  wing: string;
  floor: string;
}

export interface ComplaintCreatePayload {
  title: string;
  description: string;
  department_id: number;
  is_public?: boolean;
  floor_id?: number | null;
  hostel?: string | null;
  wing?: string | null;
  floor?: string | null;
}

export interface ComplaintResponse {
  id: number;
  title: string;
  description: string;
  department_id: number;
  department_name: string;
  created_by_id: number;
  status: string;
  is_public?: boolean;
  floor_id?: number | null;
  location?: ComplaintLocation | null;
  hostel?: string | null;
  wing?: string | null;
  floor?: string | null;
  reopen_count?: number;
  created_at: string;
  updated_at?: string;
  resolved_at?: string | null;
  handling_level?: HandlingLevel;
  /** e.g. "Wings A–B · Floor 2" for a Hostel complaint. */
  hmc_group_label?: string | null;
  escalated_at?: string | null;
  /** Last moment the owner may delete it; null once it can no longer be deleted. */
  delete_deadline?: string | null;
}

/** GET /complaints/mine/summary */
export interface MyComplaintStatusSummary {
  total: number;
  submitted: number;
  in_progress: number;
  resolved: number;
  rejected: number;
  reopened: number;
  closed: number;
}

/** GET /admin/metrics/daily — one entry per day, zero days included. */
export interface DailyComplaintActivity {
  start_date: string;
  end_date: string;
  total: number;
  max_count: number;
  days: { date: string; count: number }[];
}

export interface DuplicateComplaintItem {
  id: number;
  title: string;
  department_id: number;
  department_name: string;
  status: string;
  similarity_score: number;
  description_snippet?: string;
}

export interface DuplicateSuggestionsResponse {
  matches: DuplicateComplaintItem[];
  threshold?: number;
  disclaimer?: string;
}

export interface ComplaintStatusHistoryItem {
  id: number;
  from_status: string | null;
  to_status: string;
  actor_id: number;
  remark: string | null;
  created_at: string;
}

export interface ComplaintReopenPayload {
  remark?: string | null;
}

export interface ComplaintReopenResponse {
  id: number;
  status: string;
  reopen_count: number;
  updated_at: string;
  resolved_at?: string | null;
}

export interface ComplaintListItem {
  id: number;
  title: string;
  description_preview: string;
  department_id: number;
  department_name: string;
  status: string;
  created_at: string;
}

export interface ComplaintListQuery {
  limit?: number;
  offset?: number;
  q?: string;
  department_id?: number;
  date_from?: string;
  date_to?: string;
  sort?: 'newest' | 'oldest';
}

export interface ComplaintPage {
  items: ComplaintListItem[];
  /** Total matching complaints from the X-Total-Count header; null if the server did not send it. */
  total: number | null;
}

export interface HealthResponse {
  status: string;
  project: string;
  version: string;
  commit?: string | null;
  environment: string;
  database: string;
}

export interface ReadinessResponse {
  ready: boolean;
  database: string;
}

export interface ApiValidationErrorItem {
  field: string;
  message: string;
  type?: string;
}

export interface ResolutionMetricsResponse {
  window_days: number;
  department_id?: number | null;
  resolved_count: number;
  average_resolution_hours: number | null;
  average_resolution_days: number | null;
  median_resolution_hours: number | null;
  min_resolution_hours: number | null;
  max_resolution_hours: number | null;
}

export interface StatusCountItem {
  status: string;
  count: number;
}

export interface DepartmentCountItem {
  department_id: number;
  department_name: string;
  count: number;
}

export interface AdminMetricsSummary {
  total_complaints: number;
  status_counts: StatusCountItem[];
  department_counts: DepartmentCountItem[];
  resolution_metrics: ResolutionMetricsResponse;
}

export interface FeedItem {
  id: number;
  title: string;
  department_id: number;
  department_name: string;
  status: string;
  created_at: string;
  updated_at: string;
  reopen_count: number;
  hostel?: string | null;
  wing?: string | null;
  floor?: string | null;
}

export interface HostelFeedItem extends FeedItem {
  hostel: string | null;
  wing: string | null;
  floor: string | null;
}

export interface CoverageGapItem {
  hostel_id: number;
  hostel_name: string;
  open_count: number;
}

export interface DepartmentFeedbackSummary {
  department_id: number;
  department_name: string;
  count: number;
  average_rating: number | null;
}

export interface FeedbackMetricsResponse {
  count: number;
  average_rating: number | null;
  distribution: Record<number, number>;
  by_department: DepartmentFeedbackSummary[];
}

export interface FeedListResponse<T = FeedItem> {
  items: T[];
  total: number;
}

export interface ComplaintFeedback {
  id: number;
  complaint_id: number;
  student_id?: number;
  rating: number;
  comment?: string | null;
  created_at: string;
}

export interface SubmitFeedbackPayload {
  rating: number;
  comment?: string | null;
}
