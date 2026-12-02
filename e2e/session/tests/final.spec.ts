import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { API, EMAIL, shot } from '../env';
import { apiLogin, ConsoleGuard, recordApi, shownName, signIn, signInFromTab, subOf } from './helpers';

/**
 * Final integration (Nov 2026): profile editing, staff/admin complaint search and
 * the responsive staff/admin layouts, on the disposable local stack only.
 * Names changed here are restored through the API so the other suites keep theirs.
 */

const OPEN_TITLE = 'Projector not working in lab 3'; // IT Services, seeded (seed_base.py)
const HOSTEL_TITLE = 'Geyser broken on E2E floor'; // Hostel, E2E Hostel (seed_session.py)

async function restoreName(request: APIRequestContext, email: string, name: string) {
  const { access_token } = await apiLogin(request, email);
  const r = await request.patch(`${API}/users/me`, { headers: { Authorization: `Bearer ${access_token}` }, data: { name } });
  expect(r.status()).toBe(200);
}

async function editName(page: Page, next: string) {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit profile' }).click();
  const field = page.getByLabel(/full name/i);
  await field.fill(next);
  await page.getByRole('button', { name: 'Save changes' }).click();
}

for (const [role, email, original] of [
  ['student', EMAIL.studentA, 'E2E Student'],
  ['staff', EMAIL.itStaff, 'E2E IT Staff'],
  ['admin', EMAIL.admin, 'E2E Admin'],
] as const) {
  test(`F-PROFILE (${role}): name change is saved, shown at once, kept after reload and a new sign-in`, async ({ browser, request }) => {
    const guard = new ConsoleGuard();
    const { context, pages: [page] } = await guard.contextWithTabs(browser, ['tab1']);
    try {
      await signIn(page, email);
      await editName(page, `${original} Edited`);
      await expect(page.getByText('Your name was updated.')).toBeVisible();
      await expect(shownName(page)).toHaveText(`${original} Edited`);
      await page.reload();
      await expect(shownName(page)).toHaveText(`${original} Edited`);
      const fresh = await apiLogin(request, email);
      expect(fresh.user.name).toBe(`${original} Edited`);
      // Role and email cannot be changed through the same endpoint.
      const forged = await request.patch(`${API}/users/me`, {
        headers: { Authorization: `Bearer ${fresh.access_token}` },
        data: { name: 'X Y', role: 'admin' },
      });
      expect(forged.status()).toBe(422);
      await page.screenshot({ path: shot(`f-profile-${role}.png`), fullPage: true });
      guard.assertClean();
    } finally {
      await restoreName(request, email, original);
      await context.close();
    }
  });
}

test('F-PROFILE-XTAB: a save in flight when another tab switches accounts updates only the account that made it', async ({
  browser,
  request,
}) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  try {
    await signIn(a, EMAIL.studentA);
    await a.goto('/profile');
    await a.getByRole('button', { name: 'Edit profile' }).click();
    await a.getByLabel(/full name/i).fill('Renamed In Tab One');

    let release!: () => void;
    const released = new Promise<void>((r) => (release = r));
    let patchSub: string | null = null;
    await a.route('**/api/v1/users/me', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      patchSub = subOf(route.request());
      await released;
      await route.continue();
    });
    await a.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(() => patchSub).not.toBeNull();

    const studentB = await apiLogin(request, EMAIL.studentB);
    await b.goto('/dashboard');
    await signInFromTab(b, studentB.access_token);
    await expect(shownName(a)).toHaveText('E2E Student Two', { timeout: 10_000 });
    release();
    await a.waitForTimeout(1000);

    await expect(shownName(a)).toHaveText('E2E Student Two');
    await expect(a.getByText('Renamed In Tab One')).toHaveCount(0);
    const me = await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${studentB.access_token}` } });
    expect((await me.json()).name).toBe('E2E Student Two'); // B untouched
    const aNow = await apiLogin(request, EMAIL.studentA);
    expect(patchSub).toBe(String(aNow.user.id));
    expect(aNow.user.name).toBe('Renamed In Tab One'); // A's own change was kept
    guard.assertClean();
  } finally {
    await restoreName(request, EMAIL.studentA, 'E2E Student');
    await context.close();
  }
});

test('F-SEARCH-STAFF: staff search runs on the server and stays inside the department and hostel scope', async ({ browser }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [it] } = await guard.contextWithTabs(browser, ['it']);
  const sent = recordApi(it);
  await signIn(it, EMAIL.itStaff);
  await it.goto('/staff');
  const search = it.getByRole('searchbox', { name: 'Search complaints' });
  await search.fill('projector');
  await search.press('Enter');
  await expect(it.getByRole('button', { name: new RegExp(OPEN_TITLE) }).first()).toBeVisible();
  await search.fill(HOSTEL_TITLE.toLowerCase());
  await search.press('Enter');
  await expect(it.getByText('No matching complaints')).toBeVisible(); // a Hostel complaint never reaches IT staff
  expect(sent.some((r) => r.path === '/api/v1/staff/complaints')).toBe(true);
  await it.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toHaveValue('');
  await it.screenshot({ path: shot('f-search-staff.png'), fullPage: true });

  const warden = await guard.tab(await browser.newContext(), 'warden');
  await signIn(warden, EMAIL.warden);
  await warden.goto('/staff');
  const wsearch = warden.getByRole('searchbox', { name: 'Search complaints' });
  await wsearch.fill('projector');
  await wsearch.press('Enter');
  await expect(warden.getByText('No matching complaints')).toBeVisible(); // IT complaint not visible to Hostel staff
  await wsearch.fill('geyser');
  await wsearch.press('Enter');
  await expect(warden.getByRole('button', { name: new RegExp(HOSTEL_TITLE) }).first()).toBeVisible();
  guard.assertClean();
  await warden.context().close();
  await context.close();
});

test('F-SEARCH-ADMIN: admins search every department by student; students and staff are refused by the API', async ({
  browser,
  request,
}) => {
  const guard = new ConsoleGuard();
  const { context, pages: [page] } = await guard.contextWithTabs(browser, ['admin']);
  await signIn(page, EMAIL.admin);
  await page.goto('/admin/complaints');
  const search = page.getByRole('searchbox', { name: 'Search complaints' });
  await search.fill(EMAIL.studentA);
  await search.press('Enter');
  await expect(page.getByRole('button', { name: new RegExp(OPEN_TITLE) }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(HOSTEL_TITLE) }).first()).toBeVisible();
  await page.getByRole('button', { name: new RegExp(OPEN_TITLE) }).first().click();
  const detail = page.getByRole('complementary', { name: 'Selected complaint' });
  await expect(detail.getByText(`(${EMAIL.studentA})`)).toBeVisible();
  await page.screenshot({ path: shot('f-search-admin.png'), fullPage: true });

  for (const email of [EMAIL.studentA, EMAIL.itStaff, EMAIL.warden]) {
    const { access_token } = await apiLogin(request, email);
    const r = await request.get(`${API}/admin/complaints?q=${encodeURIComponent(EMAIL.studentA)}`, {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    expect(r.status(), email).toBe(403);
  }
  const anon = await request.get(`${API}/admin/complaints`);
  expect(anon.status()).toBe(401);
  guard.assertClean();
  await context.close();
});

test('F-SEARCH-XTAB: a staff search never carries over when another tab switches the profile to admin', async ({
  browser,
  request,
}) => {
  const guard = new ConsoleGuard();
  const { context, pages: [a, b] } = await guard.contextWithTabs(browser, ['tab1', 'tab2']);
  const sentByA = recordApi(a);
  await signIn(a, EMAIL.itStaff);
  await a.goto('/staff');
  const search = a.getByRole('searchbox', { name: 'Search complaints' });
  await search.fill('projector');
  await search.press('Enter');
  await expect(a.getByRole('button', { name: new RegExp(OPEN_TITLE) }).first()).toBeVisible();

  const admin = await apiLogin(request, EMAIL.admin);
  await b.goto('/dashboard');
  await signInFromTab(b, admin.access_token);
  await expect(a).toHaveURL(/\/admin$/, { timeout: 10_000 });
  await expect(a.getByText('Account changed in another tab')).toBeVisible();
  await a.goto('/admin/complaints');
  await expect(a.getByRole('searchbox', { name: 'Search complaints' })).toHaveValue('');
  for (const r of sentByA.filter((x) => x.path.startsWith('/api/v1/staff/'))) expect(r.sub).not.toBe(String(admin.user.id));
  for (const r of sentByA.filter((x) => x.path.startsWith('/api/v1/admin/'))) expect(r.sub).toBe(String(admin.user.id));
  guard.assertClean();
  await context.close();
});

const VIEWPORTS = [
  ['mobile', { width: 390, height: 844 }],
  ['tablet', { width: 820, height: 1180 }],
  ['desktop', { width: 1440, height: 900 }],
] as const;

for (const [label, viewport] of VIEWPORTS) {
  test(`F-RESPONSIVE (${label}): staff and admin pages fit the screen with no sideways scrolling`, async ({ browser }) => {
    const guard = new ConsoleGuard();
    const byAccount: [string, [string, string][]][] = [
      [EMAIL.itStaff, [['/staff', 'staff-complaints'], ['/profile', 'staff-profile']]],
      [EMAIL.admin, [['/admin', 'admin-overview'], ['/admin/complaints', 'admin-complaints'], ['/admin/staff', 'admin-staff']]],
      [EMAIL.studentA, [['/complaints/new', 'student-raise'], ['/profile', 'student-profile']]],
    ];
    for (const [email, pages] of byAccount) {
      const context = await browser.newContext({ viewport }); // one fresh browser profile per account
      const page = await guard.tab(context, `${label}-${email}`);
      await signIn(page, email);
      for (const [path, name] of pages) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${path} at ${label}`).toBeLessThanOrEqual(1);
        await page.screenshot({ path: shot(`f-responsive-${label}-${name}.png`), fullPage: true });
      }
      await context.close();
    }
    guard.assertClean();
  });
}
