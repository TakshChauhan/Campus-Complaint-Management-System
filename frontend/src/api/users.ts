import { apiFetch } from './client';
import type { UserSafeResponse } from '../types';

/**
 * PATCH /api/v1/users/me — only the name can change. `token` pins the request to
 * the account whose page started the edit, so a save that finishes after another
 * tab switched accounts can never be sent for, or applied to, the new account.
 */
export function updateMyProfileApi(payload: { name: string }, token: string, signal?: AbortSignal): Promise<UserSafeResponse> {
  return apiFetch<UserSafeResponse>('/users/me', { method: 'PATCH', body: payload, token, signal });
}
