import { apiFetch } from './client';
import { ComplaintFeedback, SubmitFeedbackPayload } from '../types';

/**
 * Maximum feedback comment length enforced by backend contract 7.17 (Unicode code points).
 */
export const FEEDBACK_COMMENT_MAX_LENGTH = 500;

/**
 * Count Unicode characters (code points), matching Python's `len()` / PostgreSQL `length()`.
 * Iterating a string yields whole Unicode code points so surrogate pairs (e.g. emoji) count as 1,
 * unlike UTF-16 `String.length` or native HTML `maxlength`.
 */
export function countUnicodeCharacters(text: string): number {
  let count = 0;
  for (const _ of text) {
    void _;
    count += 1;
  }
  return count;
}

/**
 * Fetch feedback for a complaint (owner only).
 * Backend contract 7.17: GET /api/v1/complaints/{id}/feedback
 */
export async function getComplaintFeedbackApi(
  complaintId: number,
  signal?: AbortSignal
): Promise<ComplaintFeedback | null> {
  return apiFetch<ComplaintFeedback | null>(`/complaints/${complaintId}/feedback`, { signal });
}

/**
 * Submit feedback for a resolved complaint (owner only, once per complaint).
 * Backend contract 7.17: POST /api/v1/complaints/{id}/feedback
 */
export async function submitComplaintFeedbackApi(
  complaintId: number,
  payload: SubmitFeedbackPayload,
  signal?: AbortSignal
): Promise<ComplaintFeedback> {
  return apiFetch<ComplaintFeedback>(`/complaints/${complaintId}/feedback`, {
    method: 'POST',
    body: payload,
    signal,
  });
}
