import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { API, EMAIL, EVIDENCE_DIR, shot } from '../env';
import { apiLogin, ConsoleGuard, recordApi, shownName, signIn, signInFromTab, subOf } from './helpers';
import path from 'node:path';

/**
 * Additional session regressions (review round 3). Same disposable stack as
 * session.spec.ts.
 */

// Titles of student A's seeded complaints (seed/seed_base.py).
const A_TITLES = ['Projector not working in lab 3', 'Wi-Fi drops in library reading room'];

async function owned(request: import('@playwright/test').APIRequestContext, token: string, title: string) {
  const r = await request.get(`${API}/complaints/mine?q=${encodeURIComponent(title)}`, { headers: { Authorization: `Bearer ${token}` } });
  return ((await r.json()) as { title: string }[]).some((c) => c.title === title);
}

async function fillComplaint(page: Page, title: string) {
  await page.getByLabel('Complaint title').fill(title);
  await page.getByLabel('Description').fill('Session regression test complaint typed by student A.');
  await page.getByLabel('Department').selectOption({ label: 'IT Services' });
}

test('R-XT1-UI: staff → admin across tabs through the real sign-out and sign-in UI', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [tab1, tab2] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  const sentByTab1 = recordApi(tab1);
  const warden = await apiLogin(request, EMAIL.warden);
  const admin = await apiLogin(request, EMAIL.admin);

  await signIn(tab1, EMAIL.warden);
  await expect(tab1).toHaveURL(/\/staff$/);
  await tab2.goto('/staff'); // same profile: tab 2 opens as the warden
  await expect(shownName(tab2)).toHaveText('E2E Warden');

  // Real UI: sign out in tab 2 ...
  await tab2.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(tab2).toHaveURL(/\/login/);
  await expect(tab1).toHaveURL(/\/login/, { timeout: 10_000 });
  await expect(tab1.getByText('You were signed out in another tab. Sign in again to continue.')).toBeVisible();
  await tab1.screenshot({ path: shot('r-xt1-ui-1-tab1-signed-out.png'), fullPage: true });

  // ... and sign in as the admin through tab 2's login form.
  await signIn(tab2, EMAIL.admin, false);
  await expect(tab2).toHaveURL(/\/admin$/);
  await expect(tab1).toHaveURL(/\/admin$/, { timeout: 10_000 });
  await expect(shownName(tab1)).toHaveText('E2E Admin');
  await tab1.screenshot({ path: shot('r-xt1-ui-2-tab1-follows-admin.png'), fullPage: true });

  const staffCalls = sentByTab1.filter((r) => r.path.startsWith('/api/v1/staff/'));
  const adminCalls = sentByTab1.filter((r) => r.path.startsWith('/api/v1/admin/'));
  console.log(`R-XT1-UI tab1: ${staffCalls.length} /staff requests (subs ${[...new Set(staffCalls.map((c) => c.sub))]}), ${adminCalls.length} /admin requests (subs ${[...new Set(adminCalls.map((c) => c.sub))]})`);
  expect(staffCalls.length).toBeGreaterThan(0);
  expect(adminCalls.length).toBeGreaterThan(0);
  for (const r of staffCalls) expect(r.sub, `${r.method} ${r.path}`).toBe(String(warden.user.id));
  for (const r of adminCalls) expect(r.sub, `${r.method} ${r.path}`).toBe(String(admin.user.id));
  guard.assertClean();
  await context.close();
});

test('R-STALE-200: late successful (200) responses for student A never update student B’s screen', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [tab1, tab2] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  const studentA = await apiLogin(request, EMAIL.studentA);
  const studentB = await apiLogin(request, EMAIL.studentB);
  const subA = String(studentA.user.id);
  await signIn(tab1, EMAIL.studentA);
  await tab2.goto('/dashboard');

  // Part 1 - a held GET of A's complaint list (the page cancels its GETs on unmount).
  let releaseGet!: () => void;
  const getReleased = new Promise<void>((r) => (releaseGet = r));
  let heldGet = false;
  const getOutcome: string[] = [];
  tab1.on('requestfailed', (r) => {
    if (r.url().includes('/complaints/mine') && subOf(r) === subA) getOutcome.push(`cancelled by the page (${r.failure()?.errorText})`);
  });
  tab1.on('response', (r) => {
    if (r.url().includes('/complaints/mine') && subOf(r.request()) === subA && heldGet) getOutcome.push(`delivered HTTP ${r.status()}`);
  });
  await tab1.route('**/api/v1/complaints/mine*', async (route) => {
    if (heldGet || subOf(route.request()) !== subA) return route.continue();
    heldGet = true;
    await getReleased;
    await route.continue().catch(() => undefined); // may already be cancelled by the page
  });
  await tab1.goto('/complaints');
  await expect.poll(() => heldGet).toBe(true);
  await signInFromTab(tab2, studentB.access_token);
  await expect(shownName(tab1)).toHaveText('E2E Student Two', { timeout: 10_000 });
  releaseGet();
  await tab1.waitForTimeout(1000);
  let visible = await tab1.locator('main').innerText();
  for (const t of A_TITLES) expect(visible).not.toContain(t);
  console.log(`R-STALE-200 part 1 (GET list): ${getOutcome.join('; ') || 'no network outcome recorded'}; A's titles shown in B's tab: 0`);
  await tab1.unroute('**/api/v1/complaints/mine*');

  // Part 2 - a held PATCH that returns A's data with 200 and is NOT cancelled.
  await signInFromTab(tab2, studentA.access_token);
  await expect(shownName(tab1)).toHaveText('E2E Student', { timeout: 10_000 });
  await tab1.goto('/profile');
  await tab1.getByRole('button', { name: 'Declare residence' }).click();
  await tab1.getByLabel('Hostel building').selectOption({ label: 'E2E Hostel' });
  await tab1.getByLabel('Wing / Block').selectOption({ label: 'Wing A' });
  await tab1.getByLabel('Floor').selectOption({ label: 'Floor 1' });
  let releasePut!: () => void;
  const putReleased = new Promise<void>((r) => (releasePut = r));
  let putSub: string | null = null;
  await tab1.route('**/api/v1/users/me/residence', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    putSub = subOf(route.request());
    await putReleased;
    await route.continue();
  });
  await tab1.getByRole('button', { name: 'Save residence' }).click();
  await expect.poll(() => putSub).toBe(subA);
  await signInFromTab(tab2, studentB.access_token);
  await expect(shownName(tab1)).toHaveText('E2E Student Two', { timeout: 10_000 });
  const late = tab1.waitForResponse((r) => r.url().endsWith('/api/v1/users/me/residence') && r.request().method() === 'PATCH');
  releasePut();
  const lateRes = await late;
  const lateBody = await lateRes.json();
  await tab1.waitForTimeout(1000);
  visible = await tab1.locator('main').innerText();
  const residenceOf = async (token: string) =>
    (await request.get(`${API}/users/me/residence`, { headers: { Authorization: `Bearer ${token}` } })).status();
  const result = {
    putSentAs: putSub,
    lateResponse: lateRes.status(),
    lateBodyIsAsResidence: lateBody?.hostel === 'E2E Hostel',
    bScreenShowsPending: visible.includes('Verification pending'),
    bScreenOffersDeclare: await tab1.getByRole('button', { name: 'Declare residence' }).isVisible(),
    serverResidenceA: await residenceOf(studentA.access_token),
    serverResidenceB: await residenceOf(studentB.access_token),
  };
  console.log(`R-STALE-200 part 2 (PATCH residence): ${JSON.stringify(result)}`);
  expect(result).toEqual({
    putSentAs: subA,
    lateResponse: 200,
    lateBodyIsAsResidence: true,
    bScreenShowsPending: false,
    bScreenOffersDeclare: true,
    serverResidenceA: 200,
    serverResidenceB: 404,
  });
  await tab1.screenshot({ path: shot('r-stale-200-b-profile-after-late-patch.png'), fullPage: true });
  guard.assertClean();
  await context.close();
});

test('R-SUBMIT-SWITCH: a complaint submitted at the moment of the switch is filed as A and never shown as B’s', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [tab1, tab2] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  const studentA = await apiLogin(request, EMAIL.studentA);
  const studentB = await apiLogin(request, EMAIL.studentB);
  await signIn(tab1, EMAIL.studentA);
  await tab1.goto('/complaints/new');
  const title = `R-SUBMIT-SWITCH ${Date.now()}`;
  await fillComplaint(tab1, title);

  // The POST leaves with A's token and is held in the network ...
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  const postSubs: (string | null)[] = [];
  await tab1.route('**/api/v1/complaints', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    postSubs.push(subOf(route.request()));
    await released;
    await route.continue();
  });
  await tab1.getByRole('button', { name: 'Submit complaint' }).click();
  await expect.poll(() => postSubs.length).toBe(1);

  // ... B signs in in tab 2 while it is in flight ...
  await tab2.goto('/dashboard');
  await signInFromTab(tab2, studentB.access_token);
  await expect(shownName(tab1)).toHaveText('E2E Student Two', { timeout: 10_000 });

  // ... then the server answers 201 (it was A's request).
  const created = tab1.waitForResponse((r) => r.url().endsWith('/api/v1/complaints') && r.request().method() === 'POST');
  release();
  expect((await created).status()).toBe(201);
  await tab1.waitForTimeout(1000);

  const result = { postSentAs: postSubs, ownedByA: await owned(request, studentA.access_token, title), ownedByB: await owned(request, studentB.access_token, title) };
  console.log(`R-SUBMIT-SWITCH ${JSON.stringify(result)}`);
  expect(result).toEqual({ postSentAs: [String(studentA.user.id)], ownedByA: true, ownedByB: false });
  await expect(tab1.getByText('Complaint reference')).toHaveCount(0); // A's confirmation is not shown to B
  await expect(tab1.getByText('Account changed in another tab')).toBeVisible();
  await tab1.screenshot({ path: shot('r-submit-switch-tab1-after.png'), fullPage: true });
  guard.assertClean();
  await context.close();
});

test('R-SUBMIT-RACE: click Submit and switch accounts in the same instant (5 rounds) — never filed under B', async ({ browser, request }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [tab1, tab2] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  const studentA = await apiLogin(request, EMAIL.studentA);
  const studentB = await apiLogin(request, EMAIL.studentB);
  const postSubs: (string | null)[] = [];
  tab1.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/v1/complaints')) postSubs.push(subOf(r));
  });
  await signIn(tab1, EMAIL.studentA);
  await tab2.goto('/dashboard');

  const outcomes: string[] = [];
  for (let round = 1; round <= 5; round++) {
    // Make sure tab 1 is A on a fresh form.
    if ((await shownName(tab1).textContent()) !== 'E2E Student') {
      await signInFromTab(tab2, studentA.access_token);
      await expect(shownName(tab1)).toHaveText('E2E Student', { timeout: 10_000 });
    }
    await tab1.goto('/complaints/new');
    const title = `R-SUBMIT-RACE round ${round} ${Date.now()}`;
    await fillComplaint(tab1, title);

    // Same instant: Submit is clicked inside tab 1 (no Playwright actionability wait)
    // while tab 2 writes B's token after a small, varying delay.
    const delayMs = [0, 5, 10, 20, 40][round - 1];
    await Promise.all([
      tab2.evaluate(([t, d]) => new Promise((r) => setTimeout(() => r(localStorage.setItem('ccms_auth_token', t as string)), d as number)), [studentB.access_token, delayMs]),
      tab1.evaluate(() => {
        const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Submit complaint'));
        button?.click();
      }),
    ]);
    await expect(shownName(tab1)).toHaveText('E2E Student Two', { timeout: 10_000 });
    await tab1.waitForTimeout(800);
    const byA = await owned(request, studentA.access_token, title);
    const byB = await owned(request, studentB.access_token, title);
    outcomes.push(`${delayMs}ms: ${byA ? 'filed as A' : 'not filed (switch won)'}`);
    expect(byB, `round ${round}: must never be filed under B`).toBe(false);
  }
  console.log(`R-SUBMIT-RACE outcomes: ${JSON.stringify(outcomes)}; every POST sent as: ${JSON.stringify([...new Set(postSubs)])}`);
  for (const s of postSubs) expect(s).toBe(String(studentA.user.id));
  guard.assertClean();
  await context.close();
});

test('R-ISOLATION: the disposable backend uses its own random JWT secret and no external services', async ({ request }) => {
  const report = JSON.parse(readFileSync(path.join(EVIDENCE_DIR, 'isolation-check.json'), 'utf8')) as { checks: Record<string, boolean> };
  console.log(`R-ISOLATION startup checks: ${JSON.stringify(report.checks)}`);
  for (const [name, ok] of Object.entries(report.checks)) expect(ok, name).toBe(true);

  // Tokens signed with secrets that exist outside this run are rejected.
  const forge = (secret: string, sub: string) => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'admin', iat: now, exp: now + 3600 })}`;
    return `${head}.${createHmac('sha256', secret).update(head).digest('base64url')}`;
  };
  const admin = await apiLogin(request, EMAIL.admin);
  const outside = {
    repoDefaultSecret: forge('dev-insecure-jwt-secret-key-change-in-production-min-32-chars', String(admin.user.id)),
    ciSecret: forge('test_secret_key_for_ci_pipeline_minimum_32_characters_long', String(admin.user.id)),
  };
  const statuses: Record<string, number> = {};
  for (const [name, token] of Object.entries(outside)) {
    statuses[name] = (await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${token}` } })).status();
  }
  statuses.thisRunsOwnToken = (await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${admin.access_token}` } })).status();
  console.log(`R-ISOLATION /users/me status by token origin: ${JSON.stringify(statuses)}`);
  expect(statuses).toEqual({ repoDefaultSecret: 401, ciSecret: 401, thisRunsOwnToken: 200 });
});
