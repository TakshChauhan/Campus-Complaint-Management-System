/**
 * Shared settings for the session regression suite. Everything comes from
 * environment variables with defaults that work when this folder sits at
 * <repo>/e2e/session. Never point these at Render, Supabase or production.
 */
import path from 'node:path';

export const PKG_DIR = __dirname;
export const REPO_ROOT = path.resolve(process.env.E2E_REPO_ROOT ?? path.join(PKG_DIR, '..', '..'));
export const FRONTEND_DIR = path.resolve(process.env.FRONTEND_DIR ?? path.join(REPO_ROOT, 'frontend'));
export const BACKEND_DIR = path.resolve(process.env.BACKEND_DIR ?? path.join(REPO_ROOT, 'backend'));
export const EVIDENCE_DIR = path.resolve(process.env.E2E_EVIDENCE_DIR ?? path.join(PKG_DIR, 'evidence'));

export const API_PORT = process.env.E2E_API_PORT ?? '8020';
export const WEB_PORT = process.env.E2E_WEB_PORT ?? '5190';
export const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
export const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;
export const API = `${API_ORIGIN}/api/v1`;

/** Same variable and default as seed/seed_base.py. Test-only; these accounts exist only in the disposable DB. */
export const PASSWORD = process.env.E2E_PASSWORD ?? 'E2e-Only-Passw0rd!';

export const EMAIL = {
  studentA: 'e2e.student@dau.ac.in',
  studentB: 'e2e.student2@dau.ac.in',
  itStaff: 'e2e.it.staff@dau.ac.in',
  warden: 'e2e.warden@dau.ac.in',
  admin: 'e2e.admin@dau.ac.in',
} as const;

export const shot = (name: string) => path.join(EVIDENCE_DIR, name);
