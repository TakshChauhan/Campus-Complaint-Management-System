/**
 * HMC (Hostel Management Committee) complaint handling.
 * Member routes need role 'hmc'; group management needs Hostel staff or admin.
 * See docs/API_CONTRACT.md §7.22–7.23 and docs/HMC_GROUP_POLICY.md §7.
 */
import { apiFetch, apiRequest } from './client';
import type { HandlingLevel } from '../types';

export interface HmcGroupSummary {
  id: number;
  name: string;
  hostel_id: number;
  hostel_name: string;
  wings: string[];
  floor_name: string;
  is_active: boolean;
}

export interface HmcComplaintItem {
  id: number;
  title: string;
  description_preview: string;
  status: string;
  is_public: boolean;
  handling_level: HandlingLevel;
  hmc_group_id: number | null;
  hmc_group_label: string | null;
  hostel: string | null;
  wing: string | null;
  floor: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  escalated_at: string | null;
}

export interface HmcComplaintDetail extends HmcComplaintItem {
  description: string;
  department_name: string;
  reopen_count: number;
  escalation_reason: string | null;
  /** False once escalated: the HMC member sees it read-only. */
  can_act: boolean;
}

export interface HmcAccount {
  id: number;
  name: string;
  email: string;
  is_active: boolean;
}

export interface HmcGroupMembers {
  group: HmcGroupSummary;
  members: HmcAccount[];
}

export interface HmcComplaintQuery {
  status?: string;
  level?: HandlingLevel;
  q?: string;
  sort?: 'newest' | 'oldest' | 'updated';
  limit?: number;
  offset?: number;
}

/** "Wings A–B · Floor 2" */
export function hmcGroupText(group: Pick<HmcGroupSummary, 'wings' | 'floor_name'>): string {
  const wings = group.wings.length > 1 ? `Wings ${group.wings.join('–')}` : `Wing ${group.wings.join('')}`;
  return `${wings} · ${group.floor_name}`;
}

export function getMyHmcGroupsApi(signal?: AbortSignal): Promise<{ groups: HmcGroupSummary[] }> {
  return apiFetch('/hmc-member/me', { signal });
}

export async function getHmcComplaintsApi(
  query: HmcComplaintQuery = {},
  signal?: AbortSignal,
): Promise<{ items: HmcComplaintItem[]; total: number | null }> {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.level) params.set('level', query.level);
  if (query.q) params.set('q', query.q);
  if (query.sort && query.sort !== 'newest') params.set('sort', query.sort);
  params.set('limit', String(query.limit ?? 50));
  params.set('offset', String(query.offset ?? 0));
  const { data, headers } = await apiRequest<HmcComplaintItem[]>(`/hmc-member/complaints?${params.toString()}`, { signal });
  const raw = headers.get('X-Total-Count');
  return { items: data, total: raw !== null && /^\d+$/.test(raw) ? Number(raw) : null };
}

export function getHmcComplaintApi(id: number, signal?: AbortSignal): Promise<HmcComplaintDetail> {
  return apiFetch(`/hmc-member/complaints/${id}`, { signal });
}

export function updateHmcComplaintStatusApi(
  id: number,
  status: 'in_progress' | 'resolved',
  remark: string,
): Promise<HmcComplaintDetail> {
  return apiFetch(`/hmc-member/complaints/${id}/status`, { method: 'PATCH', body: { status, remark } });
}

export function escalateHmcComplaintApi(id: number, reason: string): Promise<HmcComplaintDetail> {
  return apiFetch(`/hmc-member/complaints/${id}/escalate`, { method: 'POST', body: { reason } });
}

export function getHmcGroupsApi(signal?: AbortSignal): Promise<HmcGroupMembers[]> {
  return apiFetch('/hmc-groups', { signal });
}

export function getHmcAccountsApi(signal?: AbortSignal): Promise<HmcAccount[]> {
  return apiFetch('/hmc-groups/accounts', { signal });
}

export function linkHmcMemberApi(groupId: number, userId: number): Promise<HmcGroupMembers> {
  return apiFetch(`/hmc-groups/${groupId}/members`, { method: 'POST', body: { user_id: userId } });
}

export function removeHmcMemberApi(groupId: number, userId: number): Promise<void> {
  return apiFetch(`/hmc-groups/${groupId}/members/${userId}/remove`, { method: 'POST' });
}
