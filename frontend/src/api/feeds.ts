import { apiFetch, apiRequest } from './client';
import { FeedItem, FeedListResponse, HostelFeedItem } from '../types';

export interface FeedQueryOptions {
  status?: string;
  limit?: number;
  offset?: number;
  signal?: AbortSignal;
}

export interface HostelFeedQueryOptions extends FeedQueryOptions {
  /** Staff/admin only; students get 403 hostel_selection_forbidden. */
  hostelId?: number;
}

/** Why a student does or does not have hostel feed access (GET /feeds/hostel/group). */
export type HmcGroupAccess =
  | 'available'
  | 'not_applicable'
  | 'residence_missing'
  | 'residence_pending'
  | 'residence_rejected'
  | 'residence_unverified'
  | 'group_unavailable';

export interface HmcGroupInfo {
  id: number;
  name: string;
  hostel_name: string;
  /** Wing letters of the canonical pair, e.g. ["A", "B"]. */
  wings: string[];
  floor_name: string;
}

export interface MyHmcGroupResponse {
  access: HmcGroupAccess;
  group: HmcGroupInfo | null;
}

/**
 * Fetch published complaints for a non-Hostel department.
 * GET /api/v1/feeds/departments/{department_id}
 */
export async function getDepartmentFeedApi(
  departmentId: number,
  options: FeedQueryOptions = {},
): Promise<FeedListResponse<FeedItem>> {
  const params = new URLSearchParams();
  if (options.status) params.set('status', options.status);
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));

  const qs = params.toString();
  const url = `/feeds/departments/${departmentId}${qs ? `?${qs}` : ''}`;
  const { data, headers } = await apiRequest<FeedItem[]>(url, { signal: options.signal });
  const rawTotal = headers.get('X-Total-Count');
  const total = rawTotal !== null && /^\d+$/.test(rawTotal) ? Number(rawTotal) : data.length;
  return { items: data, total };
}

/**
 * Fetch published HMC/hostel-scoped complaints.
 * GET /api/v1/feeds/hostel
 */
export async function getHostelFeedApi(
  options: HostelFeedQueryOptions = {},
): Promise<FeedListResponse<HostelFeedItem>> {
  const params = new URLSearchParams();
  if (options.hostelId !== undefined && options.hostelId > 0) {
    params.set('hostel_id', String(options.hostelId));
  }
  if (options.status) params.set('status', options.status);
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));

  const qs = params.toString();
  const url = `/feeds/hostel${qs ? `?${qs}` : ''}`;
  const { data, headers } = await apiRequest<HostelFeedItem[]>(url, { signal: options.signal });
  const rawTotal = headers.get('X-Total-Count');
  const total = rawTotal !== null && /^\d+$/.test(rawTotal) ? Number(rawTotal) : data.length;
  return { items: data, total };
}

/**
 * The caller's own HMC group, derived by the backend from their verified residence.
 * GET /api/v1/feeds/hostel/group
 */
export async function getMyHmcGroupApi(signal?: AbortSignal): Promise<MyHmcGroupResponse> {
  return apiFetch<MyHmcGroupResponse>('/feeds/hostel/group', { signal });
}

/** "Wings A–B · Floor 2" (en dash between the paired wings). */
export function hmcGroupLabel(group: HmcGroupInfo): string {
  const wings = group.wings.length > 1 ? `Wings ${group.wings.join('–')}` : `Wing ${group.wings[0] ?? ''}`;
  return `${wings} · ${group.floor_name}`;
}

/**
 * Fetch a single public feed complaint item.
 * GET /api/v1/feeds/items/{complaint_id}
 */
export async function getFeedItemDetailApi(
  complaintId: number,
  signal?: AbortSignal,
): Promise<HostelFeedItem> {
  return apiFetch<HostelFeedItem>(`/feeds/items/${complaintId}`, { signal });
}
