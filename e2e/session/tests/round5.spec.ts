import { expect, test, type Browser } from '@playwright/test';
import { EMAIL, shot } from '../env';
import { apiLogin, ConsoleGuard, shownName, signIn, signInFromTab, subOf } from './helpers';

/**
 * Round-5 browser regressions. Disposable local stack only (scripts/start-backend.sh).
 *
 * R-NOLOCKS-*: the same profile with the Web Locks API unavailable, as in
 * browsers without it or non-secure (http://) origins. An init script runs before
 * any app code and either removes `navigator.locks` or makes every lock request
 * reject (as a SecurityError would). Sign-in sync, sign-out sync and "a stale
 * tab never deletes the newer token" must still hold.
 */

const NO_LOCKS = `Object.defineProperty(Navigator.prototype, 'locks', { configurable: true, get: () => undefined });`;
const REJECTING_LOCKS = `(() => {
  const fake = { request: () => Promise.reject(new DOMException('Lock request denied (test)', 'SecurityError')) };
  Object.defineProperty(Navigator.prototype, 'locks', { configurable: true, get: () => fake });
})();`;

async function profileWith(browser: Browser, guard: ConsoleGuard, script: string) {
  const context = await browser.newContext();
  await context.addInitScript(script);
  const a = await guard.tab(context, 'tab1');
  const b = await guard.tab(context, 'tab2');
  return { context, a, b };
}

for (const [label, script] of [
  ['no navigator.locks', NO_LOCKS],
  ['lock requests reject', REJECTING_LOCKS],
] as const) {
  test(`R-NOLOCKS (${label}): sign-in and sign-out still sync; a stale tab's late 401 does not delete the newer token`, async ({
    browser,
    request,
  }) => {
    const guard = new ConsoleGuard();
    const { context, a, b } = await profileWith(browser, guard, script);
    const slug = label.replace(/\W+/g, '-');

    // The init script is really in effect in both tabs.
    await a.goto('/login');
    await b.goto('/login');
    const locksState = await a.evaluate(async () => {
      const l = (navigator as Navigator & { locks?: { request: (...x: unknown[]) => Promise<unknown> } }).locks;
      if (!l) return 'absent';
      try {
        await l.request('probe', () => 0);
        return 'works';
      } catch {
        return 'rejects';
      }
    });
    expect(locksState).toBe(label === 'no navigator.locks' ? 'absent' : 'rejects');

    // 1. Sign-in sync: A signs in through the real form; B follows.
    await signIn(a, EMAIL.studentA, false);
    await expect(shownName(a)).toHaveText('E2E Student');
    const storedAfterSignIn = await a.evaluate(() => localStorage.getItem('ccms_auth_token'));
    expect(storedAfterSignIn, 'the sign-in was written to storage without the lock').not.toBeNull();
    await b.goto('/dashboard');
    await expect(shownName(b)).toHaveText('E2E Student');

    // 2. Sign-out sync: B signs out through the real UI; A is told and goes to sign-in.
    await b.getByRole('button', { name: 'Sign out' }).first().click();
    await expect(b).toHaveURL(/\/login/);
    await expect(a).toHaveURL(/\/login/, { timeout: 10_000 });
    await expect(a.getByText('You were signed out in another tab. Sign in again to continue.')).toBeVisible();
    expect(await a.evaluate(() => localStorage.getItem('ccms_auth_token'))).toBeNull();

    // 3. Stale tab: A (student A) has a request in flight; B switches the profile to
    //    student B; A's old request then fails with 401. A must not remove B's token.
    await signIn(a, EMAIL.studentA);
    await a.goto('/complaints');
    await expect(shownName(a)).toHaveText('E2E Student');
    const studentB = await apiLogin(request, EMAIL.studentB);
    let release!: () => void;
    const released = new Promise<void>((r) => (release = r));
    let heldSub: string | null = null;
    let held = false;
    await a.route('**/api/v1/complaints/mine*', async (route) => {
      if (held) return route.continue();
      held = true;
      heldSub = subOf(route.request());
      await released;
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'Could not validate credentials or token expired' }) });
    });
    await a.getByPlaceholder(/search/i).fill('x');
    await expect.poll(() => heldSub).not.toBeNull();
    await b.goto('/dashboard');
    await signInFromTab(b, studentB.access_token);
    await expect(shownName(a)).toHaveText('E2E Student Two', { timeout: 10_000 });
    release();
    await a.waitForTimeout(1000);
    await expect(shownName(a)).toHaveText('E2E Student Two');
    await expect(a).not.toHaveURL(/\/login/);
    const stored = await a.evaluate(() => localStorage.getItem('ccms_auth_token'));
    expect(stored).toBe(studentB.access_token);
    await a.screenshot({ path: shot(`r-nolocks-${slug}.png`), fullPage: true });
    console.log(`R-NOLOCKS (${label}): locks=${locksState}; sign-in stored, B followed; sign-out synced; late 401 for sub=${heldSub} left B's token in place`);
    guard.assertClean([/status of 401/]);
    await context.close();
  });
}

test('R-401-SAME: the same account signs in again elsewhere; the old token\'s 401 arrives while the replacement is still being verified', async ({
  browser,
  request,
}) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  await signIn(a, EMAIL.studentA);
  await a.goto('/complaints');
  await expect(shownName(a)).toHaveText('E2E Student');
  const oldToken = await a.evaluate(() => localStorage.getItem('ccms_auth_token'));
  await a.waitForTimeout(1100); // a new iat, so the replacement token differs
  const again = await apiLogin(request, EMAIL.studentA);
  expect(again.access_token).not.toBe(oldToken);

  // Hold tab A's verification of the replacement token (GET /users/me with it)...
  let releaseMe!: () => void;
  const meReleased = new Promise<void>((r) => (releaseMe = r));
  let meHeld = false;
  await a.route('**/api/v1/users/me', async (route) => {
    const auth = route.request().headers()['authorization'];
    if (auth === `Bearer ${again.access_token}` && !meHeld) {
      meHeld = true;
      await meReleased;
    }
    return route.continue();
  });
  // ...and make tab A's next request with the old token fail with 401.
  let releaseOld!: () => void;
  const oldReleased = new Promise<void>((r) => (releaseOld = r));
  let oldHeld = false;
  await a.route('**/api/v1/complaints/mine*', async (route) => {
    if (oldHeld || route.request().headers()['authorization'] !== `Bearer ${oldToken}`) return route.continue();
    oldHeld = true;
    await oldReleased;
    await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'Could not validate credentials or token expired' }) });
  });
  await a.getByPlaceholder(/search/i).fill('x');
  await expect.poll(() => oldHeld).toBe(true);

  await b.goto('/dashboard');
  await signInFromTab(b, again.access_token); // same account, new token
  await expect.poll(() => meHeld).toBe(true); // A is verifying the replacement

  releaseOld(); // the old token's 401 lands mid-verification
  await a.waitForTimeout(500);
  releaseMe();
  await a.waitForTimeout(1000);

  await expect(a).not.toHaveURL(/\/login/);
  await expect(shownName(a)).toHaveText('E2E Student');
  expect(await a.evaluate(() => localStorage.getItem('ccms_auth_token'))).toBe(again.access_token);
  // A's next request uses the replacement token.
  const next = a.waitForRequest((r) => r.url().includes('/api/v1/complaints/mine'));
  await a.getByPlaceholder(/search/i).fill('xy');
  expect((await next).headers()['authorization']).toBe(`Bearer ${again.access_token}`);
  await a.screenshot({ path: shot('r-401-same-account-kept.png'), fullPage: true });
  console.log('R-401-SAME: old token 401 during the replacement check -> still signed in as student A, now on the replacement token');
  guard.assertClean([/status of 401/]);
  await context.close();
});
