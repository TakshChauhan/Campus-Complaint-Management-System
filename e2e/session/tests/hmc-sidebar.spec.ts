import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { API, EMAIL, shot } from '../env';
import { apiLogin, ConsoleGuard, signIn } from './helpers';

/**
 * Final release candidate (v2): the sidebar account block and role labels, and the
 * HMC group Campus Feed, on the disposable local stack (seed/seed_hmc.py).
 */

const HMC = {
  a2: 'e2e.hmc.a2@dau.ac.in',
  b2: 'e2e.hmc.b2@dau.ac.in',
  c2: 'e2e.hmc.c2@dau.ac.in',
  pending: 'e2e.hmc.pending@dau.ac.in',
} as const;

const mainNav = (page: Page) => page.locator('.shell-sidebar').getByRole('navigation', { name: 'Main' });

async function floorIds(request: APIRequestContext, token: string) {
  const r = await request.get(`${API}/locations/hostels`, { headers: { Authorization: `Bearer ${token}` } });
  expect(r.status()).toBe(200);
  const ohm = (await r.json()).find((h: { code: string }) => h.code === 'OHM');
  const ids: Record<string, number> = {};
  for (const wing of ohm.wings) ids[wing.code.replace('OHM-', '')] = wing.floors[0].id;
  return ids;
}

async function report(request: APIRequestContext, token: string, title: string, floorId: number, departmentId: number) {
  const r = await request.post(`${API}/complaints`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, description: `${title}. Reported for the HMC browser test.`, department_id: departmentId, is_public: true, floor_id: floorId },
  });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()) as { id: number; publication_status: string };
}

for (const [role, email, labels, name] of [
  ['student', EMAIL.studentA, ['Dashboard', 'Campus Feed', 'Raise Complaint', 'My Complaints'], 'E2E Student'],
  ['it-staff', EMAIL.itStaff, ['Complaint Management', 'Campus Feed'], 'E2E IT Staff'],
  ['hostel-staff', EMAIL.warden, ['Complaint Management', 'Residence Verification', 'HMC Members', 'Campus Feed'], 'E2E Warden'],
  ['admin', EMAIL.admin, ['Dashboard', 'Complaint Management', 'Staff & Hostel Management', 'Campus Feed'], 'E2E Admin'],
] as const) {
  test(`F-SIDEBAR (${role}): role labels, no Profile item, account block opens Profile`, async ({ browser }) => {
    const guard = new ConsoleGuard();
    const { context, pages: [page] } = await guard.contextWithTabs(browser, ['tab1']);
    try {
      await signIn(page, email);
      await expect(mainNav(page).getByRole('link')).toHaveText([...labels]);
      await expect(mainNav(page).getByRole('link', { name: 'Profile', exact: true })).toHaveCount(0);
      if (role === 'hostel-staff') {
        await mainNav(page).getByRole('link', { name: 'Residence Verification' }).click();
        await expect(page).toHaveURL(/\/staff\/residences$/);
        await expect(mainNav(page).getByRole('link', { name: 'Residence Verification' })).toHaveAttribute('aria-current', 'page');
        await expect(mainNav(page).getByRole('link', { name: 'Complaint Management' })).not.toHaveAttribute('aria-current', 'page');
      }
      const account = page.locator('.shell-sidebar').getByRole('link', { name: /Open profile/ });
      await expect(account).toContainText(name);
      await page.screenshot({ path: shot(`f-sidebar-${role}.png`) });
      // Keyboard: the account block is a normal link reachable with Tab and opened with Enter.
      await account.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/profile$/);
      await expect(page.getByRole('heading', { name: 'Profile', level: 1 })).toBeVisible();
      await expect(account).toHaveAttribute('aria-current', 'page');
      guard.assertClean();
    } finally {
      await context.close();
    }
  });
}

test('F-HMC-FEED: students see only their own HMC group; cross-group reports need review and reach the affected group', async ({ browser, request }) => {
  const tokens = {
    a2: (await apiLogin(request, HMC.a2)).access_token,
    b2: (await apiLogin(request, HMC.b2)).access_token,
    c2: (await apiLogin(request, HMC.c2)).access_token,
    admin: (await apiLogin(request, EMAIL.admin)).access_token,
  };
  const deps = await (await request.get(`${API}/departments`, { headers: { Authorization: `Bearer ${tokens.a2}` } })).json();
  const hostelDep = deps.find((d: { name: string }) => d.name === 'Hostel').id;
  const itDep = deps.find((d: { name: string }) => d.name === 'IT Services').id;
  const floors = await floorIds(request, tokens.a2);

  // B/2 reports their own group (A-B, Floor 2): auto-published.
  const own = await report(request, tokens.b2, 'HMC test: Wing B floor 2 water cooler leaking', floors.B, hostelDep);
  expect(own.publication_status).toBe('published');
  // C/2 reports Wing A floor 2 (another group), under IT: still HMC-scoped, waits for review.
  const cross = await report(request, tokens.c2, 'HMC test: Wing A floor 2 Wi-Fi access point dead', floors.A, itDep);
  expect(cross.publication_status).toBe('pending_review');

  const guard = new ConsoleGuard();
  const { context, pages: [page] } = await guard.contextWithTabs(browser, ['a2']);
  try {
    await signIn(page, HMC.a2);
    await page.goto('/feed');
    await expect(page.getByText('My Hostel Feed')).toBeVisible();
    await expect(page.getByText(/Wings A–B · Floor 2/)).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0); // no hostel / wing / floor scope selector
    await expect(page.getByRole('heading', { name: 'HMC test: Wing B floor 2 water cooler leaking' })).toBeVisible();
    await expect(page.getByText('HMC test: Wing A floor 2 Wi-Fi access point dead')).toHaveCount(0);
    await page.screenshot({ path: shot('f-hmc-feed-before-review.png'), fullPage: true });

    // An admin approves the cross-group report; it reaches group A-B (the affected group).
    const decided = await request.post(`${API}/hmc/publication-requests/${cross.id}/decision`, {
      headers: { Authorization: `Bearer ${tokens.admin}` }, data: { decision: 'approved' },
    });
    expect(decided.status()).toBe(200);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'HMC test: Wing A floor 2 Wi-Fi access point dead' })).toBeVisible();
    await page.screenshot({ path: shot('f-hmc-feed-after-review.png'), fullPage: true });
    guard.assertClean();
  } finally {
    await context.close();
  }

  // The reporter's own group (C-D) never sees either item; guessing the IDs gives 404.
  const auth = { Authorization: `Bearer ${tokens.c2}` };
  const c2Feed = await (await request.get(`${API}/feeds/hostel`, { headers: auth })).json();
  expect(c2Feed.map((i: { id: number }) => i.id)).not.toContain(own.id);
  expect(c2Feed.map((i: { id: number }) => i.id)).not.toContain(cross.id);
  expect((await request.get(`${API}/feeds/items/${own.id}`, { headers: auth })).status()).toBe(404);
  // A client-chosen group or scope changes nothing.
  const tried = await (await request.get(`${API}/feeds/hostel?scope=hostel&hmc_group_id=1&group_id=1`, { headers: auth })).json();
  expect(tried).toEqual(c2Feed);
  // The IT complaint never enters the campus-wide IT feed.
  const itFeed = await (await request.get(`${API}/feeds/departments/${itDep}`, { headers: auth })).json();
  expect(itFeed.map((i: { id: number }) => i.id)).not.toContain(cross.id);
  // The reporter still tracks it in My Complaints.
  expect((await request.get(`${API}/complaints/${cross.id}`, { headers: auth })).status()).toBe(200);
});

test('F-HMC-PENDING: a pending residence sees a short notice with a link to Profile and no hostel complaints', async ({ browser }) => {
  const guard = new ConsoleGuard();
  const { context, pages: [page] } = await guard.contextWithTabs(browser, ['pending']);
  try {
    await signIn(page, HMC.pending);
    await page.goto('/feed');
    await expect(page.getByText(/waiting for Hostel staff to verify it/)).toBeVisible();
    await expect(page.getByText('My Hostel Feed')).toHaveCount(0);
    await expect(page.getByText('Loading complaints...')).toHaveCount(0);
    await expect(page.getByText(/HMC test:/)).toHaveCount(0);
    await page.screenshot({ path: shot('f-hmc-feed-pending.png'), fullPage: true });
    await page.getByRole('link', { name: 'Go to Profile' }).click();
    await expect(page).toHaveURL(/\/profile$/);
    // The hostel feed's expected 403 (residence not verified) is the only auth-related console line.
    guard.assertClean([/403/]);
  } finally {
    await context.close();
  }
});

test('F-MOBILE-SIDEBAR: at 390 px the drawer holds the account block, opens Profile, and the page never scrolls sideways', async ({ browser }) => {
  const guard = new ConsoleGuard();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = guard.watch(await context.newPage(), 'mobile');
  try {
    await signIn(page, HMC.a2);
    await page.goto('/feed');
    await expect(page.getByText(/Wings A–B · Floor 2/)).toBeVisible();
    await expect(page.getByText('Loading complaints...')).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: shot('f-mobile-feed.png'), fullPage: true });

    await page.getByRole('button', { name: 'Open menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer.getByRole('link', { name: 'Campus Feed' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Profile', exact: true })).toHaveCount(0);
    const account = drawer.getByRole('link', { name: /Open profile/ });
    await expect(account).toContainText('HMC Resident A2');
    await page.screenshot({ path: shot('f-mobile-sidebar-open.png') });
    await account.click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(drawer).toBeHidden();
    guard.assertClean();
  } finally {
    await context.close();
  }
});
