import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { API_ORIGIN, API_PORT, BACKEND_DIR, EVIDENCE_DIR, FRONTEND_DIR, PKG_DIR, REPO_ROOT, WEB_ORIGIN, WEB_PORT } from './env';

// Browser: Playwright's bundled Chromium by default; set E2E_BROWSER_CHANNEL=chrome
// (or msedge) to use an installed browser instead.
const channel = process.env.E2E_BROWSER_CHANNEL || undefined;
const label = process.env.RUN_LABEL ?? 'run';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  outputDir: path.join(EVIDENCE_DIR, `test-results-${label}`),
  reporter: [
    ['list'],
    ['junit', { outputFile: path.join(EVIDENCE_DIR, `junit-${label}.xml`) }],
    ['html', { outputFolder: path.join(EVIDENCE_DIR, `html-report-${label}`), open: 'never' }],
  ],
  // A screenshot of every page at the end of every test, plus a trace when a test fails.
  use: { baseURL: WEB_ORIGIN, trace: 'retain-on-failure', screenshot: 'on', ...devices['Desktop Chrome'], channel },
  webServer: [
    {
      command: `bash "${path.join(PKG_DIR, 'scripts', 'start-backend.sh')}"`,
      url: `${API_ORIGIN}/health/ready`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'pipe',
      env: { REPO_ROOT, BACKEND_DIR, E2E_PKG_DIR: PKG_DIR, E2E_API_PORT: API_PORT, E2E_WEB_PORT: WEB_PORT, E2E_EVIDENCE_DIR: EVIDENCE_DIR },
    },
    {
      command: `npm --prefix "${FRONTEND_DIR}" run dev -- --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB_ORIGIN,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_API_BASE_URL: API_ORIGIN, VITE_GOOGLE_AUTH_ENABLED: 'true' },
    },
  ],
});
