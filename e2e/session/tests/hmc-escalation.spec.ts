import { expect, test, type APIRequestContext } from '@playwright/test';
import { API, EMAIL, shot } from '../env';
import { apiLogin, ConsoleGuard, signIn } from './helpers';

/**
 * HMC escalation flow on the disposable stack (seed/seed_hmc.py):
 * student → HMC committee account of Wings A–B Floor 2 → (escalate) → Hostel staff.
 */

const HMC_ACCOUNT = 'e2e.hmc.committee.ab2@dau.ac.in';
const STUDENT = 'e2e.hmc.b2@dau.ac.in';
const TITLE = 'HMC flow: washroom tap leaking on B wing';

async function auth(request: APIRequestContext, email: string) {
  return { Authorization: `Bearer ${(await apiLogin(request, email)).access_token}` };
}

test('F-HMC-ESCALATE: a Hostel complaint goes to HMC first, HMC escalates, then Hostel staff handle it', async ({ browser, request }) => {
  const student = await auth(request, STUDENT);
  const warden = await auth(request, EMAIL.warden);
  const deps = await (await request.get(`${API}/departments`, { headers: student })).json();
  const hostelDep = deps.find((d: { name: string }) => d.name === 'Hostel').id;
  const hostels = await (await request.get(`${API}/locations/hostels`, { headers: student })).json();
  const ohm = hostels.find((h: { code: string }) => h.code === 'OHM');
  const floorB2 = ohm.wings.find((w: { code: string }) => w.code === 'OHM-B').floors[0].id;
  const floorC2 = ohm.wings.find((w: { code: string }) => w.code === 'OHM-C').floors[0].id;

  const created = await request.post(`${API}/complaints`, {
    headers: student,
    data: { title: TITLE, description: 'The washroom tap near room B-214 leaks all night.', department_id: hostelDep, is_public: false, floor_id: floorB2 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const complaint = await created.json();
  expect(complaint.handling_level).toBe('hmc');
  expect(complaint.hmc_group_label).toBe('Wings A–B · Floor 2');

  // Not in the Hostel staff queue yet; a C-D complaint (no HMC member) is.
  const cd = await (await request.post(`${API}/complaints`, {
    headers: student,
    data: { title: 'HMC flow: C wing corridor light', description: 'The corridor light near C-201 is out.', department_id: hostelDep, is_public: true, floor_id: floorC2 },
  })).json();
  expect(cd.handling_level).toBe('staff');
  const before = (await (await request.get(`${API}/staff/complaints?limit=100`, { headers: warden })).json()).map((c: { id: number }) => c.id);
  expect(before).not.toContain(complaint.id);
  expect(before).toContain(cd.id);

  const guard = new ConsoleGuard();
  const { context, pages: [page] } = await guard.contextWithTabs(browser, ['hmc']);
  try {
    await signIn(page, HMC_ACCOUNT);
    await expect(page).toHaveURL(/\/hmc$/);
    await expect(page.getByRole('heading', { name: 'HMC Complaints', level: 1 })).toBeVisible();
    await expect(page.locator('.shell-sidebar').getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['HMC Complaints']);
    await expect(page.getByText('Old Hostel for Men — Wings A–B · Floor 2')).toBeVisible();
    await page.getByRole('button', { name: new RegExp(TITLE) }).click();
    await expect(page.getByText('Private', { exact: true })).toBeVisible();
    await page.screenshot({ path: shot('f-hmc-member-queue.png'), fullPage: true });

    await page.getByLabel('Remark (required)').fill('Plumber from the committee checked it.');
    await page.getByRole('button', { name: 'Save status update' }).click();
    await expect(page.getByText('Status changed to in progress.')).toBeVisible();

    await page.getByLabel('Reason (required)').fill('Needs the estate plumber; the pipe is cracked.');
    await page.getByRole('button', { name: 'Escalate to hostel staff' }).click();
    await expect(page.getByText(/Reason: Needs the estate plumber; the pipe is cracked\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Escalate to hostel staff' })).toHaveCount(0);
    await page.screenshot({ path: shot('f-hmc-member-escalated.png'), fullPage: true });
    guard.assertClean();
  } finally {
    await context.close();
  }

  // The HMC account cannot reach staff routes or other wing pairs.
  const hmc = await auth(request, HMC_ACCOUNT);
  expect((await request.get(`${API}/staff/complaints`, { headers: hmc })).status()).toBe(403);
  expect((await request.get(`${API}/hmc-member/complaints/${cd.id}`, { headers: hmc })).status()).toBe(404);

  const staffGuard = new ConsoleGuard();
  const { context: wctx, pages: [wpage] } = await staffGuard.contextWithTabs(browser, ['warden']);
  try {
    await signIn(wpage, EMAIL.warden);
    await wpage.goto('/staff');
    await wpage.getByRole('searchbox', { name: 'Search complaints' }).fill('washroom tap');
    const row = wpage.getByRole('button', { name: new RegExp(TITLE) });
    await expect(row).toBeVisible();
    await expect(wpage.getByText('Escalated by HMC', { exact: true })).toBeVisible();
    await row.click();
    await expect(wpage.getByText('Escalated by HMC (Wings A–B · Floor 2)')).toBeVisible();
    await expect(wpage.getByText('Needs the estate plumber; the pipe is cracked.', { exact: true })).toBeVisible();
    await expect(wpage.getByText('Escalated to hostel staff by HMC: Needs the estate plumber; the pipe is cracked.')).toBeVisible(); // history
    await wpage.screenshot({ path: shot('f-hmc-staff-escalated.png'), fullPage: true });

    await wpage.getByRole('link', { name: 'HMC Members' }).click();
    await expect(wpage).toHaveURL(/\/staff\/hmc-members$/);
    await expect(wpage.getByRole('button', { name: 'Remove HMC OHM A-B Floor 2 from Old Hostel for Men — Wings A–B · Floor 2' })).toBeVisible();
    await expect(wpage.getByText('None — complaints go to hostel staff').first()).toBeVisible();
    await wpage.screenshot({ path: shot('f-hmc-members-page.png'), fullPage: true });
    staffGuard.assertClean();
  } finally {
    await wctx.close();
  }

  const mine = await (await request.get(`${API}/complaints/${complaint.id}`, { headers: student })).json();
  expect(mine.handling_level).toBe('staff');
  expect(mine.escalated_at).toBeTruthy();
});

for (const [label, viewport] of [
  ['mobile', { width: 390, height: 844 }],
  ['tablet', { width: 820, height: 1180 }],
] as const) {
  test(`F-HMC-RESPONSIVE (${label}): HMC pages fit the screen with no sideways scrolling`, async ({ browser }) => {
    const guard = new ConsoleGuard();
    const byAccount: [string, [string, string][]][] = [
      [HMC_ACCOUNT, [['/hmc', 'hmc-complaints']]],
      [EMAIL.warden, [['/staff/hmc-members', 'hmc-members']]],
      [EMAIL.admin, [['/admin/staff', 'admin-staff-hmc']]],
    ];
    for (const [email, pages] of byAccount) {
      const context = await browser.newContext({ viewport });
      const page = await guard.tab(context, `${label}-${email}`);
      await signIn(page, email);
      for (const [path, name] of pages) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${path} at ${label}`).toBeLessThanOrEqual(1);
        await page.screenshot({ path: shot(`f-hmc-responsive-${label}-${name}.png`), fullPage: true });
      }
      await context.close();
    }
    guard.assertClean();
  });
}
