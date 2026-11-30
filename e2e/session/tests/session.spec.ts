import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { API, EMAIL, WEB_ORIGIN, shot } from '../env';
import { apiLogin, ConsoleGuard, recordApi, shownName, signIn, signInFromTab, subOf } from './helpers';

/**
 * CCMS-01/02 browser regression suite. Disposable local stack only
 * (scripts/start-backend.sh). Two pages in ONE context = two tabs of one browser
 * profile; separate contexts = separate browser profiles.
 */

test('R-XT1: staff and admin in two tabs of one browser — staff UI never sends the admin token', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  const sentByA = recordApi(a);
  await signIn(a, EMAIL.warden);
  await expect(a).toHaveURL(/\/staff$/);
  const warden = await apiLogin(request, EMAIL.warden);
  const admin = await apiLogin(request, EMAIL.admin);

  await b.goto('/login');
  await expect(b).toHaveURL(/\/staff$/); // follows tab A's sign-in

  await signInFromTab(b, admin.access_token);
  await expect(a).toHaveURL(/\/admin$/, { timeout: 10_000 });
  await expect(shownName(a)).toHaveText('E2E Admin');
  await expect(a.getByText('Account changed in another tab')).toBeVisible();
  await a.screenshot({ path: shot('r-xt1-staff-tab-switched-to-admin.png'), fullPage: true });

  const staffCalls = sentByA.filter((r) => r.path.startsWith('/api/v1/staff/'));
  expect(staffCalls.length).toBeGreaterThan(0);
  for (const r of staffCalls) expect(r.sub, `${r.method} ${r.path}`).toBe(String(warden.user.id));
  for (const r of sentByA.filter((x) => x.path.startsWith('/api/v1/admin/'))) expect(r.sub).toBe(String(admin.user.id));
  console.log(`R-XT1 tab A: ${staffCalls.length} staff requests all as warden; then admin overview with notice`);
  guard.assertClean();
  await context.close();
});

test('R-XT2: a draft in student A’s tab can never be filed under student B; A’s own submissions stay A’s', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  await signIn(a, EMAIL.studentA);
  const studentA = await apiLogin(request, EMAIL.studentA);
  const studentB = await apiLogin(request, EMAIL.studentB);

  const titleA = `R-XT2 own complaint ${Date.now()}`;
  await a.goto('/complaints/new');
  await a.getByLabel('Complaint title').fill(titleA);
  await a.getByLabel('Description').fill('Filed by student A in tab A for the ownership regression test.');
  await a.getByLabel('Department').selectOption({ label: 'IT Services' });
  await a.getByRole('button', { name: 'Submit complaint' }).click();
  await expect(a.getByText('Complaint reference')).toBeVisible();

  const titleDraft = `R-XT2 draft ${Date.now()}`;
  await a.getByRole('button', { name: /raise another complaint/i }).click();
  await a.getByLabel('Complaint title').fill(titleDraft);
  await a.getByLabel('Description').fill('Draft typed by student A that must not be filed under B.');
  await b.goto('/dashboard');
  await signInFromTab(b, studentB.access_token);

  await expect(shownName(a)).toHaveText('E2E Student Two', { timeout: 10_000 });
  await expect(a.getByText('Account changed in another tab')).toBeVisible();
  await expect(a.getByLabel('Complaint title')).toHaveValue('');
  await a.screenshot({ path: shot('r-xt2-student-tab-switched.png'), fullPage: true });

  const owned = async (token: string, title: string) => {
    const r = await request.get(`${API}/complaints/mine?q=${encodeURIComponent('R-XT2')}`, { headers: { Authorization: `Bearer ${token}` } });
    return ((await r.json()) as { title: string }[]).some((c) => c.title === title);
  };
  const result = {
    ownByA: await owned(studentA.access_token, titleA),
    ownByB: await owned(studentB.access_token, titleA),
    draftByA: await owned(studentA.access_token, titleDraft),
    draftByB: await owned(studentB.access_token, titleDraft),
  };
  console.log(`R-XT2 ownership ${JSON.stringify(result)}`);
  expect(result).toEqual({ ownByA: true, ownByB: false, draftByA: false, draftByB: false });
  guard.assertClean();
  await context.close();
});

test('R-XT3: signing out in one tab signs out every tab of the profile', async ({ browser }) => {
  const guard = new ConsoleGuard();
  const context = await browser.newContext();
  const a = await guard.tab(context, 'tab1');
  await signIn(a, EMAIL.itStaff);
  const b = await guard.tab(context, 'tab2');
  await b.goto('/staff');
  await expect(shownName(b)).toHaveText('E2E IT Staff');

  await b.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(b).toHaveURL(/\/login/);
  await expect(a).toHaveURL(/\/login/, { timeout: 10_000 });
  await expect(a.getByText('You were signed out in another tab. Sign in again to continue.')).toBeVisible();
  expect(await a.evaluate(() => localStorage.getItem('ccms_auth_token'))).toBeNull();
  await a.screenshot({ path: shot('r-xt3-signed-out-elsewhere.png'), fullPage: true });
  guard.assertClean();
  await context.close();
});

test('R-XT4: separate browser profiles keep student, staff and admin signed in simultaneously', async ({ browser }) => {
  const guard = new ConsoleGuard();
  const profiles: BrowserContext[] = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()]);
  const [s, st, ad] = await Promise.all(profiles.map((c, i) => guard.tab(c, ['student', 'staff', 'admin'][i])));
  await signIn(s, EMAIL.studentA);
  await signIn(st, EMAIL.warden);
  await signIn(ad, EMAIL.admin);
  await expect(s).toHaveURL(/\/dashboard$/);
  await expect(st).toHaveURL(/\/staff$/);
  await expect(ad).toHaveURL(/\/admin$/);

  const sentByStaff = recordApi(st);
  await st.getByRole('button', { name: 'Refresh' }).first().click();
  await st.waitForTimeout(800);
  expect(sentByStaff.filter((r) => r.path === '/api/v1/staff/complaints').length).toBeGreaterThan(0);

  await s.getByRole('button', { name: 'Sign out' }).first().click();
  await st.reload();
  await ad.reload();
  await expect(shownName(st)).toHaveText('E2E Warden');
  await expect(shownName(ad)).toHaveText('E2E Admin');
  guard.assertClean();
  for (const c of profiles) await c.close();
});

test('R-REFRESH: refresh restores the most recent account; same-account re-login keeps the page', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  await signIn(a, EMAIL.studentA);
  await a.goto('/complaints/new');
  await a.getByLabel('Complaint title').fill('Kept while the same account signs in again');

  const again = await apiLogin(request, EMAIL.studentA);
  const verified = a.waitForRequest((r) => r.url().endsWith('/api/v1/users/me') && r.headers()['authorization'] === `Bearer ${again.access_token}`);
  await b.goto('/dashboard');
  await signInFromTab(b, again.access_token);
  await verified; // the replacement token is verified with the server (Fix 3)
  await a.waitForTimeout(500);
  await expect(a.getByLabel('Complaint title')).toHaveValue('Kept while the same account signs in again');
  await expect(a.getByText('Account changed in another tab')).toHaveCount(0);

  const studentB = await apiLogin(request, EMAIL.studentB);
  await signInFromTab(b, studentB.access_token);
  await expect(shownName(a)).toHaveText('E2E Student Two', { timeout: 10_000 });
  await a.reload();
  await expect(shownName(a)).toHaveText('E2E Student Two');
  await expect(a).toHaveURL(/\/complaints\/new$/); // students may stay on this page
  guard.assertClean();
  await context.close();
});

test('R-401: a delayed 401 from the previous account does not sign out the newer session', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  await signIn(a, EMAIL.studentA);
  await a.goto('/complaints');
  const studentA = await apiLogin(request, EMAIL.studentA);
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

  release(); // A's old request now fails with 401
  await a.waitForTimeout(1000);
  await expect(shownName(a)).toHaveText('E2E Student Two');
  await expect(a).not.toHaveURL(/\/login/);
  const stored = await a.evaluate(() => localStorage.getItem('ccms_auth_token'));
  console.log(`R-401 held request sub=${heldSub}; after the late 401: still student B; storage kept=${stored === studentB.access_token}`);
  expect(heldSub).toBe(String(studentA.user.id));
  expect(stored).toBe(studentB.access_token);
  guard.assertClean([/status of 401/]); // the deliberately delayed 401 is logged by Chrome
  await context.close();
});

/** Mock only Google's side and the four Google endpoints; everything else is the real backend. */
async function mockGoogle(context: BrowserContext, signInAs: { access_token: string; user: { id: number } }, linkUser: { id: number }) {
  const linkCalls: { endpoint: string; sub: string | null }[] = [];
  await context.route('**/__mock_google_popup*', (route) => {
    const kind = new URL(route.request().url()).searchParams.get('kind');
    const type = kind === 'link' ? 'CCMS_GOOGLE_LINK_SUCCESS' : 'CCMS_GOOGLE_AUTH_SUCCESS';
    const auto = new URL(route.request().url()).searchParams.get('auto') !== '0';
    const post = `window.opener.postMessage({type:'${type}',ticket:'mock-ticket-0123456789'}, '*');`;
    return route.fulfill({
      contentType: 'text/html',
      body: auto ? `<script>${post}</script>` : `<p>Mock Google consent</p><script>window.finish = () => { ${post} };</script>`,
    });
  });
  await context.route('**/api/v1/auth/google/start', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ authorization_url: `${WEB_ORIGIN}/__mock_google_popup?kind=login`, state: 's' }) }),
  );
  await context.route('**/api/v1/auth/google/exchange', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: signInAs.access_token, token_type: 'bearer', expires_in: 86400, user: signInAs.user }) }),
  );
  return { linkCalls, linkUser };
}

async function mockGoogleLink(context: BrowserContext, linkCalls: { endpoint: string; sub: string | null }[], linkedUser: object, auto: boolean) {
  await context.route('**/api/v1/auth/google/link/start', (route) => {
    linkCalls.push({ endpoint: 'link/start', sub: subOf(route.request()) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ authorization_url: `${WEB_ORIGIN}/__mock_google_popup?kind=link&auto=${auto ? 1 : 0}`, state: 's' }) });
  });
  await context.route('**/api/v1/auth/google/link/exchange', (route) => {
    const sub = subOf(route.request());
    linkCalls.push({ endpoint: 'link/exchange', sub });
    // Like the backend: the handoff ticket belongs to the user who started linking; another user's token gets 403.
    const owner = String((linkedUser as { id: number }).id);
    if (sub !== owner) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ detail: 'Account mismatch' }) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ message: 'linked', user: { ...linkedUser, google_linked: true } }) });
  });
}

test('R-GOOGLE: Google sign-in and account linking still work, and sync across tabs', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const context = await browser.newContext();
  const studentA = await apiLogin(request, EMAIL.studentA);
  const { linkCalls } = await mockGoogle(context, studentA, studentA.user);
  await mockGoogleLink(context, linkCalls, studentA.user, true);

  const a = await guard.tab(context, 'tab1');
  const b = await guard.tab(context, 'tab2');
  await a.goto('/login');
  await b.goto('/login');
  await a.getByRole('button', { name: /sign in with google/i }).click();
  await expect(a).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await expect(shownName(a)).toHaveText('E2E Student');
  await expect(b).toHaveURL(/\/dashboard$/, { timeout: 10_000 });

  await a.goto('/profile');
  await a.getByRole('button', { name: /connect google account/i }).click();
  await expect(a.getByText(/Google account connected successfully/)).toBeVisible({ timeout: 15_000 });
  console.log(`R-GOOGLE link requests: ${JSON.stringify(linkCalls)}`);
  expect(linkCalls.map((c) => c.sub)).toEqual([String(studentA.user.id), String(studentA.user.id)]);
  guard.assertClean();
  await context.close();
});

test('R-GOOGLE-SWITCH: linking started by student A completes for A even if tab 2 signs in as B while the popup is open', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const context = await browser.newContext();
  const studentA = await apiLogin(request, EMAIL.studentA);
  const studentB = await apiLogin(request, EMAIL.studentB); // only to query B's server-side state at the end
  const { linkCalls } = await mockGoogle(context, studentA, studentA.user);
  await mockGoogleLink(context, linkCalls, studentA.user, false); // popup waits until we finish it

  const tab1 = await guard.tab(context, 'tab1');
  const tab2 = await guard.tab(context, 'tab2');
  // 1. Student A starts Google linking in tab 1.
  await signIn(tab1, EMAIL.studentA);
  await tab1.goto('/profile');
  const popupPromise = context.waitForEvent('page');
  await tab1.getByRole('button', { name: /connect google account/i }).click();
  const popup = guard.watch(await popupPromise, 'popup');
  // 2. The Google popup stays open.
  await popup.waitForURL(/__mock_google_popup/);
  await expect(popup.getByText('Mock Google consent')).toBeVisible();
  expect(linkCalls).toEqual([{ endpoint: 'link/start', sub: String(studentA.user.id) }]);

  // 3. Student B signs in in tab 2, through the real UI. In one browser profile that
  //    means signing out first (which also signs tab 1 out), then signing in as B;
  //    tab 1 follows to B.
  await tab2.goto('/dashboard');
  await tab2.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(tab1).toHaveURL(/\/login/, { timeout: 10_000 });
  await signIn(tab2, EMAIL.studentB, false);
  await expect(shownName(tab2)).toHaveText('E2E Student Two');
  await expect(shownName(tab1)).toHaveText('E2E Student Two', { timeout: 10_000 });
  const tokenB = await tab2.evaluate(() => localStorage.getItem('ccms_auth_token'));

  // 4. Student A's Google linking completes.
  await popup.evaluate(() => (window as unknown as { finish: () => void }).finish());
  await expect.poll(() => linkCalls.length, { timeout: 10_000 }).toBe(2);
  await tab1.waitForTimeout(800);

  // 5. Both linking requests used Student A's original token.
  console.log(`R-GOOGLE-SWITCH link requests: ${JSON.stringify(linkCalls)}`);
  expect(linkCalls).toEqual([
    { endpoint: 'link/start', sub: String(studentA.user.id) },
    { endpoint: 'link/exchange', sub: String(studentA.user.id) },
  ]);

  // 6. Student B's session is unchanged in both tabs and in storage.
  for (const tab of [tab1, tab2]) await expect(shownName(tab)).toHaveText('E2E Student Two');
  expect(await tab1.evaluate(() => localStorage.getItem('ccms_auth_token'))).toBe(tokenB);
  await expect(tab1.getByText(/Google account connected successfully/)).toHaveCount(0);

  // 7. The link went to A, not B: B's profile still shows Google as not connected, and the real
  //    backend still reports B unlinked. (The backend binds the link to the user whose token called
  //    /link/start and refuses a ticket for another user: test_google_link_exchange_rejects_wrong_user.)
  await tab1.goto('/profile');
  await expect(tab1.getByRole('button', { name: /connect google account/i })).toBeVisible();
  const me = await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${studentB.access_token}` } });
  expect((await me.json()).google_linked).toBeFalsy();
  await tab1.screenshot({ path: shot('r-google-switch-tab1-shows-b-unlinked.png'), fullPage: true });
  guard.assertClean();
  await context.close();
});

test('R-RBAC: a student cannot use staff or admin pages or APIs', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const context = await browser.newContext();
  const page: Page = await guard.tab(context, 'student');
  await signIn(page, EMAIL.studentA);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: "This page isn't available for your account" })).toBeVisible();
  await page.goto('/staff');
  await expect(page.getByRole('heading', { name: "This page isn't available for your account" })).toBeVisible();
  const student = await apiLogin(request, EMAIL.studentA);
  const h = { headers: { Authorization: `Bearer ${student.access_token}` } };
  expect((await request.get(`${API}/admin/staff`, h)).status()).toBe(403);
  expect((await request.get(`${API}/staff/complaints`, h)).status()).toBe(403);
  guard.assertClean();
  await context.close();
});
