import { expect, test, type Page } from '@playwright/test';
import { EMAIL, PASSWORD, shot } from '../env';
import { ConsoleGuard, signIn } from './helpers';

/**
 * Staff / HMC self sign-up (team decision, 2 Dec 2026) in a real browser on the disposable stack:
 * the admin generates the codes, a department staff member and an HMC member sign up on the
 * Staff tab, then sign in on the normal login page.
 */

const IT_EMAIL = 'e2e.signup.it@dau.ac.in';
const HMC_EMAIL = 'e2e.signup.hmc.cd2@dau.ac.in';

async function generate(page: Page, kind: 'department staff' | 'HMC members') {
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Staff sign-up codes' }) });
  await panel.getByRole('button', { name: new RegExp(`^Generate( new)? code for ${kind}$`, 'i') }).click();
  const label = kind === 'department staff' ? 'Department staff sign-up code' : 'HMC members sign-up code';
  const code = (await panel.getByLabel(label).textContent())?.trim() ?? '';
  expect(code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  return code;
}

async function fillAccount(page: Page, name: string, email: string) {
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('University email').fill(email);
  await page.getByLabel(/^Password\b/).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
}

test('F-STAFF-SIGNUP: admin codes, then staff and HMC members sign up on the Staff tab and sign in', async ({ browser }) => {
  const guard = new ConsoleGuard();

  // 1. Admin generates both codes on Staff & hostels.
  const adminCtx = await browser.newContext();
  const admin = await guard.tab(adminCtx, 'admin');
  await signIn(admin, EMAIL.admin);
  await admin.goto('/admin/staff');
  const staffCode = await generate(admin, 'department staff');
  await admin.screenshot({ path: shot('f-signup-admin-codes.png'), fullPage: true });
  const hmcCode = await generate(admin, 'HMC members');
  expect(hmcCode).not.toBe(staffCode);
  await adminCtx.close();

  // 2. Department staff sign-up (IT Services); wrong code first.
  const itCtx = await browser.newContext();
  const it = await guard.tab(itCtx, 'it-signup');
  await it.goto('/register');
  await expect(it.getByRole('tab', { name: 'Student' })).toHaveAttribute('aria-selected', 'true');
  await it.getByRole('tab', { name: 'Staff' }).click();
  await expect(it.getByRole('heading', { name: 'Create a staff account' })).toBeVisible();
  await fillAccount(it, 'E2E Signup IT', IT_EMAIL);
  await it.getByRole('combobox', { name: /^Department/ }).selectOption({ label: 'IT Services' });
  await it.getByLabel('Sign-up code').fill('WRNG-WRNG-WRNG');
  await it.getByRole('button', { name: 'Create account' }).click();
  await expect(it.getByText('This code is not valid. Ask the admin for the current code.')).toBeVisible();
  await it.getByLabel('Sign-up code').fill(hmcCode); // the HMC code does not open a staff account
  await it.getByRole('button', { name: 'Create account' }).click();
  await expect(it.getByText('This code is not valid. Ask the admin for the current code.')).toBeVisible();
  await it.getByLabel('Sign-up code').fill(staffCode.toLowerCase());
  await it.screenshot({ path: shot('f-signup-staff-form.png'), fullPage: true });
  await it.getByRole('button', { name: 'Create account' }).click();
  await expect(it).toHaveURL(/\/login$/);
  await expect(it.getByText('Account created. You can sign in now.')).toBeVisible();
  await expect(it.getByLabel('University email')).toHaveValue(IT_EMAIL);
  await it.getByLabel(/^Password\b/).fill(PASSWORD);
  await it.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(it).toHaveURL(/\/staff/);
  await expect(it.locator('.shell-user__name').first()).toHaveText('E2E Signup IT');
  await itCtx.close();

  // 3. HMC member sign-up: Old Hostel for Men, Wings C-D, Floor 2.
  const hmcCtx = await browser.newContext();
  const hmc = await guard.tab(hmcCtx, 'hmc-signup');
  await hmc.goto('/register?as=staff');
  await hmc.getByRole('radio', { name: 'HMC member' }).check();
  await fillAccount(hmc, 'E2E Signup HMC CD2', HMC_EMAIL);
  await hmc.getByRole('combobox', { name: /^Hostel/ }).selectOption({ label: 'Old Hostel for Men' });
  await hmc.getByRole('combobox', { name: /^Wing pair/ }).selectOption({ label: 'Wings C-D' });
  await hmc.getByRole('combobox', { name: /^Floor/ }).selectOption({ label: 'Floor 2' });
  await hmc.getByLabel('Sign-up code').fill(hmcCode);
  await hmc.screenshot({ path: shot('f-signup-hmc-form.png'), fullPage: true });
  await hmc.getByRole('button', { name: 'Create account' }).click();
  await expect(hmc).toHaveURL(/\/login$/);
  await signIn(hmc, HMC_EMAIL, false);
  await expect(hmc).toHaveURL(/\/hmc$/);
  await expect(hmc.getByText('Old Hostel for Men — Wings C–D · Floor 2')).toBeVisible();
  await hmc.screenshot({ path: shot('f-signup-hmc-landed.png'), fullPage: true });

  // 4. Login page itself is unchanged: no tabs there.
  await hmcCtx.close();
  const plainCtx = await browser.newContext();
  const plain = await guard.tab(plainCtx, 'login');
  await plain.goto('/login');
  await expect(plain.getByRole('tab')).toHaveCount(0);
  await plainCtx.close();

  guard.assertClean([/403/]);
});

for (const [label, viewport] of [
  ['mobile', { width: 390, height: 844 }],
  ['tablet', { width: 820, height: 1180 }],
] as const) {
  test(`F-STAFF-SIGNUP-RESPONSIVE (${label}): the sign-up tabs and staff form fit the screen`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await page.goto('/register?as=staff');
    await expect(page.getByRole('heading', { name: 'Create a staff account' })).toBeVisible();
    await expect(page.getByText('Loading…')).toHaveCount(0);
    if (await page.getByRole('radio', { name: 'HMC member' }).isEnabled()) {
      await page.getByRole('radio', { name: 'HMC member' }).check();
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: shot(`f-signup-responsive-${label}.png`), fullPage: true });
    await ctx.close();
  });
}
