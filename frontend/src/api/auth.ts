import { apiFetch } from './client';
import { GoogleLinkExchangeResponse, GoogleLinkStatusResponse, TokenResponse, UserSafeResponse } from '../types';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface GoogleAuthStartResponse {
  authorization_url: string;
  state: string;
}

const SIGN_IN_TIMEOUT = 75_000;

/** POST /auth/login — returns a token; the caller (AuthContext) decides whether to store it. */
export function loginApi(payload: LoginPayload): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/auth/login', { timeoutMs: SIGN_IN_TIMEOUT, method: 'POST', body: payload, auth: false });
}

/**
 * POST /auth/register — creates a student account and returns its public profile.
 * Registration never creates a browser session: the student signs in afterwards.
 */
export function registerApi(payload: RegisterPayload): Promise<UserSafeResponse> {
  return apiFetch<UserSafeResponse>('/auth/register', { method: 'POST', body: payload, auth: false });
}

export function startGoogleAuthApi(client_challenge: string): Promise<GoogleAuthStartResponse> {
  return apiFetch<GoogleAuthStartResponse>('/auth/google/start', {
    timeoutMs: SIGN_IN_TIMEOUT,
    method: 'POST',
    body: { client_challenge },
    auth: false,
  });
}

export function exchangeGoogleTicketApi(ticket: string, client_verifier: string): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/auth/google/exchange', {
    timeoutMs: SIGN_IN_TIMEOUT,
    method: 'POST',
    body: { ticket, client_verifier },
    auth: false,
  });
}

/** `token` pins the request to the account that started linking (see AuthContext). */
export function startGoogleLinkApi(client_challenge: string, token?: string | null): Promise<GoogleAuthStartResponse> {
  return apiFetch<GoogleAuthStartResponse>('/auth/google/link/start', {
    method: 'POST',
    body: { client_challenge },
    auth: true,
    token,
  });
}

export function exchangeGoogleLinkTicketApi(
  ticket: string,
  client_verifier: string,
  token?: string | null,
): Promise<GoogleLinkExchangeResponse> {
  return apiFetch<GoogleLinkExchangeResponse>('/auth/google/link/exchange', {
    method: 'POST',
    body: { ticket, client_verifier },
    auth: true,
    token,
  });
}

export function getGoogleStatusApi(): Promise<GoogleLinkStatusResponse> {
  return apiFetch<GoogleLinkStatusResponse>('/auth/google/status', {
    method: 'GET',
    auth: true,
  });
}

/** `token`: verify this token instead of the tab's session token (used before adopting it). */
export function getCurrentUserApi(token?: string | null): Promise<UserSafeResponse> {
  return apiFetch<UserSafeResponse>('/users/me', { token, timeoutMs: SIGN_IN_TIMEOUT });
}

export interface VerifyEmailResponse {
  message: string;
  email: string | null;
}

export interface ResendVerificationResponse {
  message: string;
}

/** Verifies an emailed, single-use token; does NOT create an authenticated session. */
/** CCMS-09: the registration password is required alongside the emailed token. */
export function verifyEmailApi(token: string, password: string): Promise<VerifyEmailResponse> {
  return apiFetch<VerifyEmailResponse>('/auth/verify-email', {
    method: 'POST', body: { token, password }, auth: false,
  });
}

/** Neutral response, including for an email address with no account. */
export function resendVerificationApi(email: string): Promise<ResendVerificationResponse> {
  return apiFetch<ResendVerificationResponse>('/auth/resend-verification', {
    method: 'POST', body: { email }, auth: false,
  });
}

export interface ForgotPasswordResponse {
  message: string;
}

export interface ResetPasswordPayload {
  token: string;
  password: string;
}

export interface ResetPasswordResponse {
  message: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface ChangePasswordResponse {
  message: string;
}

/** Requests a single-use password reset link via email. Always returns 202 neutral message. */
export function forgotPasswordApi(email: string): Promise<ForgotPasswordResponse> {
  return apiFetch<ForgotPasswordResponse>('/auth/forgot-password', {
    method: 'POST',
    body: { email },
    auth: false,
  });
}

/** Resets account password using the token sent in the reset email. */
export function resetPasswordApi(payload: ResetPasswordPayload): Promise<ResetPasswordResponse> {
  return apiFetch<ResetPasswordResponse>('/auth/reset-password', {
    method: 'POST',
    body: payload,
    auth: false,
  });
}

/** Updates the authenticated user's password after verifying their current password. */
export function changePasswordApi(payload: ChangePasswordPayload): Promise<ChangePasswordResponse> {
  return apiFetch<ChangePasswordResponse>('/users/me/change-password', {
    method: 'POST',
    body: payload,
    auth: true,
  });
}

// --- Staff / HMC member sign-up with the admin's code (login is unchanged) ---

export type StaffSignupAccountType = 'staff' | 'hmc';

export interface StaffSignupOptions {
  staff_signup_open: boolean;
  hmc_signup_open: boolean;
  departments: { id: number; name: string }[];
  hostels: {
    hostel_id: number;
    hostel_name: string;
    wing_pairs: { label: string; floors: { hmc_group_id: number; floor_name: string }[] }[];
  }[];
}

export interface StaffRegisterPayload extends RegisterPayload {
  account_type: StaffSignupAccountType;
  signup_code: string;
  department_id?: number;
  hmc_group_id?: number;
}

/** GET /auth/staff-signup/options — public; lists only what the admin has opened. */
export function getStaffSignupOptionsApi(signal?: AbortSignal): Promise<StaffSignupOptions> {
  return apiFetch<StaffSignupOptions>('/auth/staff-signup/options', { auth: false, signal });
}

/** POST /auth/register/staff — no session is created; the person signs in afterwards. */
export function registerStaffApi(payload: StaffRegisterPayload): Promise<UserSafeResponse> {
  return apiFetch<UserSafeResponse>('/auth/register/staff', { method: 'POST', body: payload, auth: false });
}
