import { expect, test } from '@playwright/test';
import { API, EMAIL, PASSWORD } from '../env';
import { ConsoleGuard, shownName, signIn, signInFromTab } from './helpers';

// Runs only when the disposable backend issues 1-minute tokens (E2E_TOKEN_MINUTES=1).
test.skip(process.env.E2E_TOKEN_MINUTES !== '1', 'needs E2E_TOKEN_MINUTES=1');
test.setTimeout(240_000);

test('R-EXPIRY: the old token’s timer cannot end a newer session; the newer one still expires on time', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  await signIn(a, EMAIL.studentA);
  await expect(shownName(a)).toHaveText('E2E Student');
  const t0 = Date.now();

  await a.waitForTimeout(25_000);
  const r = await request.post(`${API}/auth/login`, { data: { email: EMAIL.studentB, password: PASSWORD } });
  const newer = (await r.json()).access_token as string;
  await b.goto('/dashboard');
  await signInFromTab(b, newer);
  await expect(shownName(a)).toHaveText('E2E Student Two', { timeout: 10_000 });

  // Past the FIRST token's expiry (~60 s after t0) but before the newer one's (~85 s).
  await a.waitForTimeout(Math.max(0, t0 + 68_000 - Date.now()));
  await expect(shownName(a)).toHaveText('E2E Student Two');
  expect(await a.evaluate(() => localStorage.getItem('ccms_auth_token'))).toBe(newer);
  console.log(`R-EXPIRY at +${Math.round((Date.now() - t0) / 1000)}s: still Student Two`);

  await expect(a).toHaveURL(/\/login/, { timeout: 40_000 });
  await expect(a.getByText('Your session has expired. Sign in again to continue.')).toBeVisible();
  console.log(`R-EXPIRY signed out at +${Math.round((Date.now() - t0) / 1000)}s`);
  guard.assertClean();
  await context.close();
});
